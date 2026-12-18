import { features, members, models, tasks, tiers } from '@/lib/ai/config';
import { quotaEnforcementEnabled, readGatewayConfig } from '@/lib/ai/gateway';
import { isAdultAIEligible } from '@/lib/ai/adult-eligibility.mjs';
import { provider } from '@/lib/ai/provider';
import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';

const invalid = () => new LearningError(400, 'Check the AI settings and try again.');
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
function number(value: unknown, min: number, max: number, int = true) {
  if (typeof value !== 'number' || !Number.isFinite(value) || int && !Number.isSafeInteger(value) || value < min || value > max)
    throw invalid();
  return value;
}

function validate(input: unknown) {
  if (!record(input)) throw invalid();
  const { enforce, pause, fallback, disabledModels, tier, fx, fxAt, maxConcurrent, maxInput, maxOutput, thresholds, rules } = input;
  if ([enforce, pause, fallback].some(value => typeof value !== 'boolean') ||
      !Array.isArray(disabledModels) || disabledModels.length > models.length || disabledModels.some(value => !members(models, value)) ||
      !members(['free','unverified'], tier) || !Array.isArray(thresholds) || thresholds.length > 10 ||
      !Array.isArray(rules) || rules.length > 60 || !record(input.tasks) ||
      fx !== null && (typeof fxAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fxAt) || !Number.isFinite(Date.parse(fxAt))))
    throw invalid();
  const assignments = Object.fromEntries(Object.entries(input.tasks).map(([task, value]) => {
    if (!members(tasks, task) || !record(value)) throw invalid();
    const { model, fallback, maxOutput, timeoutMs, thinking, enabled, allowHigherCostFallback } = value;
    if (model !== undefined && !members(models, model) || fallback !== undefined && fallback !== false && !members(models, fallback) ||
        enabled !== undefined && typeof enabled !== 'boolean' || allowHigherCostFallback !== undefined && typeof allowHigherCostFallback !== 'boolean' ||
        thinking !== undefined && !members(['LOW','MEDIUM','HIGH'], thinking)) throw invalid();
    return [task, { model, fallback, thinking, enabled, allowHigherCostFallback,
      maxOutput: maxOutput === undefined ? undefined : number(maxOutput, 64, 32000),
      timeoutMs: timeoutMs === undefined ? undefined : number(timeoutMs, 1000, 90000) }];
  }));
  const seen = new Set<string>();
  const limits = rules.map(rule => {
    if (!record(rule) || !members(['minute','hour','day','month','campaign'], rule.window) ||
      (rule.scope !== undefined && !members(tiers, rule.scope)) || (rule.feature !== undefined && !members(features, rule.feature)) ||
      (rule.model !== undefined && !members(models, rule.model)) ||
      (rule.window === 'campaign' && rule.scope !== 'trial') || (rule.model !== undefined && rule.operations !== undefined))
      throw invalid();
    const key = [rule.window,rule.scope,rule.feature,rule.model].join(':');
    if (seen.has(key) || !['operations','attempts','input','output','usd'].some(field => rule[field] !== undefined)) throw invalid();
    seen.add(key);
    return { window:rule.window, scope:rule.scope, feature:rule.feature, model:rule.model,
      ...Object.fromEntries(['operations','attempts','input','output','usd'].filter(field => rule[field] !== undefined)
        .map(field => [field, number(rule[field], 0, 2_000_000_000, field !== 'usd')])) };
  });
  if (enforce && !quotaEnforcementEnabled())
    throw new LearningError(403, 'Quota enforcement requires separate deployment approval.');
  const paid=input.paidControls;
  const paidControls=paid===undefined?undefined:(()=>{
    if(!record(paid))throw invalid();
    const counts=['premiumOrdinary','premiumGrades','trialOrdinary','trialGrades','dailyAttempts','lunaRpm','terraRpm'];
    const money=['premiumInr','trialInr','dailyInr','monthlyInr','trialGlobalInr','grantMonthlyInr'];
    return Object.fromEntries([...counts.map(key=>[key,number(paid[key],0,10000)]),
      ...money.map(key=>[key,number(paid[key],0,1000000,false)])]);
  })();
  return { enforce, pause, fallback, disabledModels, tier,
    fx:fx === null ? null : number(fx, 1, 10000, false), fxAt:fx === null ? null : fxAt,
    maxConcurrent:number(maxConcurrent, 1, 100), maxInput:number(maxInput, 1024, 1000000),
    maxOutput:number(maxOutput, 64, 32000), thresholds:[...new Set(thresholds.map(value => number(value, 1, 100)))].sort((a,b) => a-b),
    tasks:assignments, rules:limits, ...(paidControls?{paidControls}:{}) };
}

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const student = new URL(request.url).searchParams.get('student')?.toLowerCase() ?? null;
    if (student && !uuid.test(student)) throw invalid();
    const openAI=provider()==='openai';
    const [config, totals, pricing, audit, studentUsage,finance, allowance, eligibility] = await Promise.all([
      readGatewayConfig(db), db.rpc('ai_gateway_overview', { p_student:student }),
      db.from('ai_gateway_pricing').select('*').order('effective_at', { ascending:false }).limit(40),
      db.from('ai_gateway_audit').select('created_at,actor,action').order('created_at', { ascending:false }).limit(20),
      student ? db.rpc(openAI?'ai_openai_student_usage':'ai_gateway_student_usage',{p_student:student}) : Promise.resolve({data:null,error:null}),
      openAI?db.rpc('ai_openai_finance'):Promise.resolve({data:null,error:null}),
      openAI&&student ? db.rpc('ai_openai_student_allowance',{p_student:student}) : Promise.resolve({data:null,error:null}),
      student ? db.from('profiles').select('role,status,ai_age_verified_at').eq('id',student).maybeSingle()
        : Promise.resolve({data:null,error:null}),
    ]);
    if (totals.error || pricing.error || audit.error || studentUsage.error || finance.error || allowance.error) throw new Error('AI reports unavailable');
    const studentAIEligibility = eligibility.error ? null : eligibility.data ? {
      eligible:isAdultAIEligible(eligibility.data),
      canVerify:eligibility.data.role==='student'&&eligibility.data.status==='approved',
      verifiedAt:eligibility.data.ai_age_verified_at,
    } : null;
    return json({ config, totals:totals.data, pricing:pricing.data, audit:audit.data, studentUsage:studentUsage.data,
      finance:finance.data,student,allowance:allowance.data,studentAIEligibility,adultEligibilityConfigured:!student||!eligibility.error,
      provider:openAI?'openai':'gemini',enforcementApproved:quotaEnforcementEnabled() });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 32_000);
    if (input.confirm !== true) throw new LearningError(400, 'Confirm the change before saving.');
    if (input.action === 'settings') {
      const settings=validate(input.settings);
      if(!settings.paidControls && (await readGatewayConfig(db)).paidControls)throw invalid();
      const result = await db.rpc('ai_gateway_save', { p_actor:actor, p_settings:settings });
      if (result.error) throw new LearningError(503,'AI settings could not be saved.');
    } else if (input.action === 'adult-ai-access') {
      if (typeof input.student !== 'string' || !uuid.test(input.student) || typeof input.eligible !== 'boolean') throw invalid();
      const {data,error}=await db.rpc('admin_set_ai_adult_access',{
        p_actor:actor,p_student:input.student,p_verified:input.eligible,
      });
      if(error) throw new LearningError(503,'Adult AI access could not be updated. Verify the staging eligibility migration is applied.');
      if(data!==true) throw new LearningError(409,'Only student accounts can be verified, and verification requires approved status.');
    } else if (input.action === 'student-allowance') {
      if (provider() !== 'openai' || typeof input.student !== 'string' || !uuid.test(input.student)) throw invalid();
      const update = input.allowance;
      if (update !== null && !record(update)) throw invalid();
      const settings = update === null ? null : {
        ordinary: update.ordinary === null ? null : number(update.ordinary, 0, 10000),
        grades: update.grades === null ? null : number(update.grades, 0, 10000),
        spendInr: update.spendInr === null ? null : number(update.spendInr, 0, 1000, false),
        bonusCredits: number(update.bonusCredits, 0, 10000),
        bonusTokens: number(update.bonusTokens, 0, 1000000),
      };
      const {data,error}=await db.rpc('ai_openai_save_allowance',{p_actor:actor,p_student:input.student,p_update:settings});
      if(error) throw new LearningError(503,'The student allowance could not be saved.');
      if(!data) throw new LearningError(409,'This student has no active AI allowance period.');
    } else if (input.action === 'pricing') {
      const { model, effectiveAt, source } = input;
      if (!members(models, model) || typeof effectiveAt !== 'string' || !Number.isFinite(Date.parse(effectiveAt)) ||
          Date.parse(effectiveAt) <= Date.now() || typeof source !== 'string' ||
          !/^https:\/\/(?:ai\.google\.dev|aistudio\.google\.com|developers\.openai\.com)\//.test(source) || source.length > 300) throw invalid();
      const result = await db.rpc('ai_gateway_add_price', {
        p_actor:actor,p_model:model,p_effective:effectiveAt,p_source:source,
        p_input:number(input.input,0,1000,false),p_output:number(input.output,0,1000,false),p_cached:number(input.cached,0,1000,false),
      });
      if (result.error) throw new LearningError(409,'That pricing version could not be saved. Check the effective date.');
    } else throw invalid();
    return json({ ok:true });
  } catch (error) { return failure(error); }
}
