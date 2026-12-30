import 'server-only';

import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { aiReservation, requireStudentAIEligibility } from '@/lib/billing/ai';
import { readStudentAIEligibility } from './adult-eligibility.mjs';
import { checkMinorPromptSafety, MINOR_SAFE_PROMPT_PREFIX } from './safety.mjs';
import { LearningError } from '@/lib/learning/server';
import { streamStudyContent } from '@/lib/gemini/stream-study.mjs';
import { members, geminiModels as models, openAIModels, type Feature, type GatewayConfig, type Model, type Task } from './config';
import { AI_BUSY_WAIT_MS, aiBusyError, sleep } from './budgeted-openai';
import { nextOutputReservation } from './openai-budget.mjs';
import { normalizeUsage } from './usage.mjs';
import { generateOpenAI, openAIRequest, openAITaskLimits } from './openai-responses.mjs';
import { openAIStagingProject, provider, providerStatus } from './provider';
import { openAIAcademicRun } from './openai-academic.mjs';
import { isAuthorizedOpenAICanary } from './openai-canary-policy.mjs';
import {
  isAIProviderAllowed,
  isHybridGeminiEnabled,
  resolveStudentHybridChain,
} from './student-runtime-policy.mjs';

type Options = {
  prompt: string; fallbackPrompt?: string; maxOutputTokens?: number;
  responseSchema?: object; fallback?: string | false; repair?: boolean; evaluationModel?: Model;
  preferredTier?: 'lite' | 'flash' | 'frontier' | 'openai';
};
type Controls = {
  signal: AbortSignal; progress?: (phase: 'answering'|'fallback') => void;
  limits?: { first: number; primary: number; combined: number };
  observe?: NonNullable<Parameters<typeof streamStudyContent>[1]>['observe'];
  transport?: 'stream'|'unary';
};
export const quotaEnforcementEnabled = () => process.env.LOCKDIN_AI_ENFORCE_APPROVED === 'true';

export async function readGatewayConfig(db: SupabaseClient) {
  const { data, error } = await db.from('ai_gateway_config').select('settings').eq('singleton', true).single();
  if (error || !data) throw new LearningError(503, 'AI controls are temporarily unavailable.', 'AI_DISABLED');
  return data.settings as GatewayConfig;
}

export function stableAIId(value: string) {
  const hash = createHash('sha256').update(value).digest('hex');
  return hash.slice(0,8)+'-'+hash.slice(8,12)+'-4'+hash.slice(13,16)+'-a'+hash.slice(17,20)+'-'+hash.slice(20,32);
}

export async function getStudentAIAvailability(db: SupabaseClient, studentId: string): Promise<{
  enabled: boolean;
  pathway: 'adult' | 'minor' | null;
  code: string;
  message: string | null;
}> {
  const selectedProvider = provider();
  if (!isAIProviderAllowed({
    provider: selectedProvider,
    isStudent: true,
    openAIStudentPolicyApproved: process.env.LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED === 'true',
    geminiAppUseApproved: process.env.LOCKDIN_GEMINI_APP_USE_APPROVED === 'true',
  })) {
    return {
      enabled: false,
      pathway: null,
      code: 'AI_DISABLED',
      message: selectedProvider === 'openai' && process.env.LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED !== 'true'
        ? 'AI is paused for student accounts pending OpenAI student policy approval.'
        : 'AI is paused pending provider and eligibility approval.',
    };
  }
  // Asked for together: this check is in front of every AI answer.
  const settings = readGatewayConfig(db).then((cfg) => cfg, () => null);
  const eligibility = await readStudentAIEligibility(db, studentId, {
    minorPolicyApproved: process.env.LOCKDIN_OPENAI_MINOR_POLICY_APPROVED === 'true',
    zdrConfirmed: process.env.LOCKDIN_OPENAI_ZDR_CONFIRMED === 'true',
    collegeCohortApproved: process.env.LOCKDIN_OPENAI_COLLEGE_COHORT_APPROVED === 'true',
  });
  const pathway: 'adult' | 'minor' | null =
    eligibility.pathway === 'adult' ? 'adult' : eligibility.pathway === 'minor' ? 'minor' : null;
  if (eligibility.state === 'unavailable') {
    return { enabled: false, pathway: null, code: eligibility.code, message: eligibility.reason };
  }
  if (!eligibility.eligible) {
    return { enabled: false, pathway, code: eligibility.code, message: eligibility.reason };
  }
  try {
    const cfg = await settings;
    if (!cfg) throw new Error('AI controls are temporarily unavailable.');
    if (cfg.pause) return { enabled: false, pathway, code: 'AI_DISABLED', message: 'This AI tool is temporarily paused.' };
    if (selectedProvider === 'openai' && (typeof cfg.fx !== 'number' || !Number.isFinite(cfg.fx) || cfg.fx <= 0)) {
      return { enabled: false, pathway, code: 'AI_NOT_CONFIGURED', message: 'Live AI FX configuration is missing for this environment.' };
    }
  } catch {
    return { enabled: false, pathway, code: 'AI_DISABLED', message: 'AI controls are temporarily unavailable.' };
  }
  if (!providerStatus().isConfigured) {
    return { enabled: false, pathway, code: 'AI_NOT_CONFIGURED', message: 'Live AI generation is not enabled for this environment.' };
  }
  return { enabled: true, pathway, code: 'AVAILABLE', message: null };
}

/** How long one answer may take to write. */
const WRITING_MS = 100000;
type AIProviderOverride = { provider: 'openai'; canaryRun: string };

export function aiOperation(db: SupabaseClient, student: string | null, feature: Feature | 'evaluation', id: string, actor?: string, override?: AIProviderOverride) {
  const selectedProvider = override?.provider ?? provider();
  const owner = student ?? 'admin:' + (actor || 'shared');
  let activeRequestId = id;
  async function finish(usedProvider: 'openai' | 'gemini', attempt: string, outcome: { usage?: unknown; status: string; http: number|null; latency: number }) {
    const { error } = await db.rpc(usedProvider==='openai'?'ai_openai_finish':'ai_gateway_finish', {
      p_attempt: attempt, p_status: outcome.status, p_http: outcome.http,
      p_latency: outcome.latency, p_usage: normalizeUsage(outcome.usage),
    });
    if (error) console.warn('AI usage finalization failed', { feature, code: error.code });
  }

  async function generate(task: Task, options: Options, controls: Controls) {
    if (!isAIProviderAllowed({
      provider: selectedProvider,
      isStudent: student !== null,
      openAIStudentPolicyApproved: process.env.LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED === 'true',
      geminiAppUseApproved: process.env.LOCKDIN_GEMINI_APP_USE_APPROVED === 'true',
    })) {
      console.warn('AI provider policy blocked request', {
        feature,
        task,
        provider: selectedProvider,
        isStudent: student !== null,
        code: 'AI_DISABLED',
      });
      throw new LearningError(
        503,
        selectedProvider === 'openai' && student !== null && process.env.LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED !== 'true'
          ? 'AI is paused for student accounts pending OpenAI student policy approval.'
          : 'AI is paused pending provider and eligibility approval.',
        'AI_DISABLED',
      );
    }
    let studentPathway: 'adult' | 'minor' | null = null;
    if (student) {
      try {
        const eligibility = await requireStudentAIEligibility(db, student);
        studentPathway = eligibility.pathway;
      } catch (error) {
        console.warn('Student AI eligibility check blocked request', {
          feature,
          task,
          code: error instanceof LearningError ? error.code : 'AI_ELIGIBILITY_REQUIRED',
        });
        throw error;
      }
    }
    let promptText = options.prompt;
    let fallbackPromptText = options.fallbackPrompt;
    if (studentPathway === 'minor') {
      const safety = checkMinorPromptSafety(promptText);
      if (!safety.safe) {
        console.warn('Minor AI prompt blocked by safety filter', { feature, task, code: 'AI_CONTENT_FILTERED' });
        throw new LearningError(422, safety.reason ?? 'Request blocked by minor safety filter.', 'AI_CONTENT_FILTERED');
      }
      promptText = `${MINOR_SAFE_PROMPT_PREFIX}\n\n${promptText}`;
      if (fallbackPromptText) fallbackPromptText = `${MINOR_SAFE_PROMPT_PREFIX}\n\n${fallbackPromptText}`;
    }
    const cfg = await readGatewayConfig(db);
    const route = cfg.tasks[task];
    if (cfg.pause || route?.enabled === false) {
      console.warn('AI gateway paused or task disabled', {
        feature,
        task,
        paused: cfg.pause,
        routeEnabled: route?.enabled !== false,
        code: 'AI_DISABLED',
      });
      throw new LearningError(503, 'This AI tool is temporarily paused.', 'AI_DISABLED');
    }
    if(selectedProvider==='openai'){
      const canary = override?.provider === 'openai';
      const adminVerifyAuthorized = canary && override?.canaryRun === 'admin-verify' &&
        student === null && feature === 'evaluation' &&
        openAIStagingProject() && process.env.LOCKDIN_OPENAI_LIVE_APPROVED === 'true' && !!process.env.OPENAI_API_KEY;
      const canaryAuthorized = adminVerifyAuthorized || (canary && isAuthorizedOpenAICanary({
        student,feature,actor,canaryRun:override.canaryRun,expectedRun:openAIAcademicRun,
        stagingProject:openAIStagingProject(),
        liveApproved:process.env.LOCKDIN_OPENAI_LIVE_APPROVED==='true'&&process.env.LOCKDIN_OPENAI_ACADEMIC_RUN===openAIAcademicRun,
        hasApiKey:!!process.env.OPENAI_API_KEY,
      }));
      if (canary && !canaryAuthorized)
        throw new LearningError(403, 'The protected staging academic canary is not authorized.', 'AI_DISABLED');
      const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
      const hybridActive = !override && student !== null && isHybridGeminiEnabled({
        provider: selectedProvider,
        isStudent: true,
        hybridGeminiApproved: process.env.LOCKDIN_GEMINI_STUDENT_HYBRID_APPROVED === 'true',
        hasGeminiKey: Boolean(geminiKey && geminiKey !== 'your-gemini-api-key-here'),
      });
      let triedGeminiCascade = false;
      if (hybridActive) {
        let usageByModel: Record<string, number> = {};
        try {
          const { data: usageData, error: usageError } = await db.rpc('ai_gemini_student_usage', { p_student: student });
          if (!usageError && usageData && typeof usageData === 'object' && !Array.isArray(usageData)) {
            usageByModel = usageData as Record<string, number>;
          }
        } catch {
          usageByModel = {};
        }
        const geminiChain = resolveStudentHybridChain({
          task,
          preferredTier: options.preferredTier,
          usageByModel,
          disabledModels: cfg.disabledModels ?? [],
        });
        if (geminiChain.length > 0) {
          triedGeminiCascade = true;
          const maxOutputTokens = Math.min(cfg.maxOutput, route?.maxOutput ?? Infinity, options.maxOutputTokens ?? 8192);
          const cap = route?.timeoutMs;
          const limits = {
            first: Math.min(cap ?? 20000, controls.limits?.first ?? 20000, 15000),
            // A full explanation takes a while to write. The first words still have to come quickly.
            primary: Math.min(cap ?? WRITING_MS, controls.limits?.primary ?? WRITING_MS, WRITING_MS),
            combined: Math.min(cap ?? WRITING_MS, controls.limits?.combined ?? WRITING_MS, WRITING_MS),
          };
          for (let idx = 0; idx < geminiChain.length; idx += 1) {
            controls.signal.throwIfAborted();
            const modelId = geminiChain[idx];
            const geminiReqId = stableAIId(`${id}:gemini:${modelId}`);
            try {
              const geminiResult = await streamStudyContent({
                prompt: promptText,
                fallbackPrompt: fallbackPromptText,
                responseSchema: undefined,
                repair: options.repair,
                apiKey: geminiKey,
                model: modelId,
                fallback: false,
                maxOutputTokens,
                studio: true,
                thinkingLevel: route?.thinking,
                startAttempt: async (draft: { model: string; kind: string; body: string; signal: AbortSignal }) => {
                  const estimateInput = Buffer.byteLength(draft.body, 'utf8') + 128;
                  const { data, error } = await db.rpc('ai_student_reserve', {
                    p_student: student,
                    p_request: geminiReqId,
                    p_feature: feature,
                    p_task: task,
                    p_model: modelId,
                    p_kind: idx === 0 ? 'primary' : 'fallback',
                    p_input: estimateInput,
                    p_output: maxOutputTokens,
                  });
                  if (error || !data || data.error) {
                    throw new LearningError(503, 'Gemini candidate skipped.', data?.error || 'AI_DISABLED');
                  }
                  const attempt: string = data.attempt;
                  try {
                    draft.signal.throwIfAborted();
                    const dispatch = await db.rpc('ai_gateway_dispatch', { p_attempt: attempt });
                    if (dispatch.error || dispatch.data !== true) {
                      throw new LearningError(503, 'The AI request could not start. Please retry.', 'AI_DISABLED');
                    }
                  } catch (problem) {
                    await finish('gemini', attempt, { status: 'cancelled_before_dispatch', http: null, latency: 0 });
                    throw problem;
                  }
                  return (outcome: { usage?: unknown; status: string; http: number|null; latency: number }) =>
                    finish('gemini', attempt, outcome);
                },
              }, { ...controls, limits, transport: undefined });
              if (options.responseSchema) {
                JSON.parse(geminiResult.text);
              }
              activeRequestId = geminiReqId;
              return geminiResult;
            } catch (geminiError) {
              if (controls.signal.aborted) throw geminiError;
              console.warn('Hybrid Gemini candidate failed, cascading', {
                feature,
                task,
                model: modelId,
                code: geminiError instanceof Error ? geminiError.message.slice(0, 80) : 'unknown',
              });
              if (idx === 0) controls.progress?.('fallback');
            }
          }
        }
      }
      if(!canary && !providerStatus().isConfigured) {
        console.warn('OpenAI provider not configured for environment', { feature, task, code: 'AI_NOT_CONFIGURED' });
        throw new LearningError(503,'Live AI generation is not enabled for this environment.','AI_NOT_CONFIGURED');
      }
      if (typeof cfg.fx !== 'number' || !Number.isFinite(cfg.fx) || cfg.fx <= 0) {
        console.warn('OpenAI gateway FX rate not configured', { feature, task, code: 'AI_NOT_CONFIGURED' });
        throw new LearningError(503, 'Live AI FX configuration is missing for this environment.', 'AI_NOT_CONFIGURED');
      }
      let model=(feature==='evaluation'&&student===null?options.evaluationModel:undefined) ??
        (members(openAIModels,route?.model)?route.model:task==='study-advanced'||task==='rescue-grading'?openAIModels[1]:openAIModels[0]);
      if(!members(openAIModels,model)||cfg.disabledModels.includes(model))
        throw new LearningError(503,'This AI model is temporarily unavailable.','AI_DISABLED');
      const plan=(name:string)=>{
        const [inputCap,outputCap]=openAITaskLimits(task,name);
        const output=Math.min(outputCap,cfg.maxOutput,route?.maxOutput??Infinity,options.maxOutputTokens??8192);
        const payload=openAIRequest({model:name,prompt:promptText,schema:options.responseSchema,maxOutput:output,
          effort:route?.thinking?.toLowerCase()??(name===openAIModels[1]?'low':'none')});
        const input=Buffer.byteLength(JSON.stringify(payload),'utf8')+384;
        return {output,payload,input,fits:input<=Math.min(inputCap,cfg.maxInput)};
      };
      let {output,payload,input,fits}=plan(model);
      // Luna reads and writes ten times as much for the same money.
      const canSwitch=!canary&&feature!=='evaluation'&&model===openAIModels[1]&&!cfg.disabledModels.includes(openAIModels[0]);
      const takeLuna=()=>{ model=openAIModels[0]; ({output,payload,input,fits}=plan(model)); };
      if(!fits&&canSwitch) takeLuna();
      if(!fits)
        throw new LearningError(422,'This request is too large for its AI budget. Choose a smaller section or fewer questions.','AI_INPUT_LIMIT');
      controls.signal.throwIfAborted();
      const openAIRequestId = triedGeminiCascade ? stableAIId(`${id}:openai-fallback`) : id;
      activeRequestId = openAIRequestId;
      const client=new OpenAI({apiKey:process.env.OPENAI_API_KEY,baseURL:'https://api.openai.com/v1',maxRetries:0,logLevel:'off'});
      const reserve=()=>db.rpc('ai_openai_reserve',{
        p_student:student,p_owner:owner,p_request:openAIRequestId,p_feature:feature,p_task:model===openAIModels[0]&&['study-advanced','rescue-grading'].includes(task)?'study-basic':task,p_model:model,
        p_kind:options.repair?'repair':'primary',p_input:input,p_output:output,
      });
      const wanted=output;
      let {data,error}=await reserve();
      let waited=0;
      for(let guard=0;guard<24&&!error;guard+=1){
        if(data?.error==='busy'&&waited<AI_BUSY_WAIT_MS.length){
          await sleep(AI_BUSY_WAIT_MS[waited]);
          waited+=1;
          controls.signal.throwIfAborted();
        }else if(data?.error==='size'){
          // One answer may only cost so much. Better a full answer from Luna than half of one from the dearer model.
          const smaller=nextOutputReservation(output);
          if(canSwitch&&model===openAIModels[1]&&(!smaller||smaller<Math.min(wanted,5000)))takeLuna();
          else if(smaller){output=smaller;payload.max_output_tokens=smaller;}
          else break;
        }else break;
        ({data,error}=await reserve());
      }
      if(error||!data) throw new LearningError(503,'AI usage could not be verified.','AI_DISABLED');
      if(data.error==='busy') throw aiBusyError();
      if(data.error==='budget')
        throw new LearningError(429,'You have used up your AI allowance for this month. Check your usage for the reset date.','AI_QUOTA_EXCEEDED');
      if(data.error==='duplicate'||data.error==='completed')
        throw new LearningError(409,'This request is already in progress or saved. Check your recent results.','AI_ALREADY_REQUESTED');
      if(data.error==='size')
        throw new LearningError(422,'This request would exceed its AI cost ceiling. Choose a smaller section or fewer questions.','AI_INPUT_LIMIT');
      if(data.error) {
        console.warn('OpenAI reserve rejected request', { feature, task, model, reserveError: data.error });
        if (data.error === 'unpriced')
          throw new LearningError(503, 'Live AI model pricing is not configured for this environment.', 'AI_NOT_CONFIGURED');
        throw new LearningError(503,'AI generation is unavailable for this account or request.','AI_DISABLED');
      }
      const attempt:string=data.attempt;
      try {
        controls.signal.throwIfAborted();
        const dispatch=await db.rpc('ai_openai_dispatch',{p_attempt:attempt});
        if(dispatch.error||dispatch.data!==true)
          throw new LearningError(503,'The AI request could not start. Please retry.','AI_DISABLED');
      }catch(error){
        await finish('openai', attempt,{status:'cancelled_before_dispatch',http:null,latency:0});
        throw error;
      }
      return generateOpenAI({client,payload,signal:controls.signal,progress:controls.progress,
        timeout:Math.min(route?.timeoutMs??WRITING_MS,controls.limits?.primary??WRITING_MS,controls.limits?.combined??WRITING_MS),
        onFinish:(outcome:{ usage?: unknown; status: string; http: number|null; latency: number })=>finish('openai', attempt,outcome)});
    }
    if(selectedProvider!=='gemini') throw new LearningError(503,'AI is paused.','AI_DISABLED');
    const primary = (feature === 'evaluation' && student === null ? options.evaluationModel : undefined) ?? route?.model ?? (process.env.GEMINI_MODEL?.trim() || models[0]);
    const requestedFallback = options.fallback === false ? false : route?.fallback ?? options.fallback ?? (process.env.GEMINI_FALLBACK_MODEL?.trim() || models[1]);
    if (!members(models, primary) || cfg.disabledModels.includes(primary))
      throw new LearningError(503, 'The configured AI model is temporarily unavailable.', 'AI_DISABLED');
    const fallback = cfg.fallback && members(models, requestedFallback) && !cfg.disabledModels.includes(requestedFallback)
      && (primary !== models[1] || requestedFallback !== models[0] || route?.allowHigherCostFallback === true) ? requestedFallback : false;
    const maxOutputTokens = Math.min(cfg.maxOutput, route?.maxOutput ?? Infinity, options.maxOutputTokens ?? 8192);
    const estimateOutput = maxOutputTokens;
    const cap = route?.timeoutMs;
    const limits = cap ? {
      first: Math.min(cap, controls.limits?.first ?? 20000), primary: Math.min(cap, controls.limits?.primary ?? 40000),
      combined: Math.min(cap, controls.limits?.combined ?? 65000),
    } : controls.limits;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new LearningError(503, 'Gemini is not configured for this environment.', 'AI_NOT_CONFIGURED');
    const enforce = cfg.enforce && quotaEnforcementEnabled();
    const legacy = aiReservation(db, student);
    return streamStudyContent({
      prompt: promptText, fallbackPrompt: fallbackPromptText, responseSchema: options.responseSchema, repair: options.repair, apiKey, model: primary, fallback, maxOutputTokens, studio: true,
      thinkingLevel: route?.thinking,
      startAttempt: async (draft: { model: string; kind: string; body: string; signal: AbortSignal }) => {
        const estimateInput = Buffer.byteLength(draft.body, 'utf8') + 128;
        const { data, error } = await db.rpc('ai_gateway_reserve', {
          p_student: student, p_owner: owner, p_request: id, p_feature: feature,
          p_task: task, p_model: draft.model, p_kind: draft.kind,
          p_input: estimateInput, p_output: estimateOutput, p_enforce: enforce,
        });
        if (error || !data) {
          console.warn('AI reservation unavailable', { feature, code: error?.code });
          if (enforce) throw new LearningError(503, 'AI usage could not be verified.', 'AI_DISABLED');
          await legacy(options.prompt, maxOutputTokens);
          draft.signal.throwIfAborted();
          return undefined;
        }
        if (data.error === 'budget') throw new LearningError(429, 'You’ve reached your current AI allowance. Check your usage for the reset date.', 'AI_QUOTA_EXCEEDED');
        if (data.error === 'duplicate' || data.error === 'completed')
          throw new LearningError(409, 'This request is already in progress or saved. Check your recent results.', 'AI_ALREADY_REQUESTED');
        if (data.error === 'size') throw new LearningError(400, 'This request exceeds the model input or output limit. Try a smaller selection.', 'AI_INPUT_LIMIT');
        if (data.error) throw new LearningError(503, 'This AI tool is temporarily unavailable.', 'AI_DISABLED');
        const attempt: string = data.attempt;
        try {
          await legacy(draft.kind === 'fallback' ? options.fallbackPrompt ?? options.prompt : options.prompt, maxOutputTokens);
          draft.signal.throwIfAborted();
          const dispatch = await db.rpc('ai_gateway_dispatch', { p_attempt: attempt });
          if (dispatch.error || dispatch.data !== true) throw new LearningError(503, 'The AI request could not start. Please retry.', 'AI_DISABLED');
        } catch (problem) {
          await finish('gemini', attempt, { status: 'cancelled_before_dispatch', http: null, latency: 0 });
          throw problem;
        }
        return (outcome: { usage?: unknown; status: string; http: number|null; latency: number }) => finish('gemini', attempt, outcome);
      },
    }, { ...controls, limits, transport: feature === 'evaluation' && student === null ? controls.transport : undefined });
  }
  async function complete() {
    const { error } = await db.rpc('ai_gateway_complete', { p_owner: owner, p_feature: feature, p_request: activeRequestId });
    if (error) console.warn('AI operation finalization failed', { feature, code: error.code });
  }
  return { generate, complete };
}
