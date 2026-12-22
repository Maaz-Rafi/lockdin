import { academicFixtures } from '@/lib/ai/academic-fixtures';
import { academicSuite, scoreAcademicSuite } from '@/lib/ai/academic-suite.mjs';
import OpenAI from 'openai';
import { geminiModels as models, members, openAIModels, type Model } from '@/lib/ai/config';
import { aiOperation, readGatewayConfig, stableAIId } from '@/lib/ai/gateway';
import { normalizeUsage } from '@/lib/ai/usage.mjs';
import { aiReservation } from '@/lib/billing/ai';
import { geminiFailure } from '@/lib/gemini/failure.mjs';
import { streamStudyContent } from '@/lib/gemini/stream-study.mjs';
import { adminContext, body, failure, json, LearningError, rateLimit } from '@/lib/learning/server';
import { openAIStagingProject, provider } from '@/lib/ai/provider';
import { checkOpenAIAcademicCase, openAIAcademicCase, openAIAcademicFixtures, openAIAcademicRun, openAIAcademicRunFixtures } from '@/lib/ai/openai-academic.mjs';

import { readQuiz } from '@/lib/learning/study-activities';

export const maxDuration = 120;
const canaryPrefix = 'openai-academic:' + openAIAcademicRun;
const liveCanaryApproved = () => process.env.LOCKDIN_OPENAI_LIVE_APPROVED === 'true' &&
  process.env.LOCKDIN_OPENAI_ACADEMIC_RUN === openAIAcademicRun;
const candidate = 'gemini-3.6-flash';
const generationLimits = {first:18000,primary:30000,combined:30000};
type Observation = Parameters<NonNullable<Parameters<typeof streamStudyContent>[1]['observe']>>[0];
type Diagnostics = Omit<Observation,'usage'> & { usage:ReturnType<typeof normalizeUsage>|null };

function safeDiagnostics({usage,...timing}:Observation):Diagnostics {
  const normalized=normalizeUsage(usage);
  return {...timing,usage:normalized.exact?normalized:null};
}

async function lookup(key:string,path:string,signal:AbortSignal) {
  return fetch('https://generativelanguage.googleapis.com/v1beta/models'+path,{
    headers:{'x-goog-api-key':key},redirect:'error',cache:'no-store',
    signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
  }).catch(()=>null);
}

function parseFormat(response:string) {
  try { const parsed=JSON.parse(response); return !!parsed && typeof parsed==='object'; }
  catch { return false; }
}

function testSettings() {
  const apiKey=process.env.GEMINI_API_KEY;
  if (provider()!=='gemini' || process.env.VERCEL_ENV!=='preview' || process.env.LOCKDIN_AI_FREE_TEST_CONFIRMED!=='true' ||
      process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://hlhjukqalaprooxxqqje.supabase.co' || !apiKey)
    throw new LearningError(403,'Academic comparisons require the verified Free Tier staging configuration.');
  return apiKey;
}

export async function GET(request:Request) {
  try {
    const {db}=await adminContext(request);
    if(openAIStagingProject()){
      let liveApproved=!!process.env.OPENAI_API_KEY && liveCanaryApproved();
      if(liveApproved){
        const [closed,claimed]=await Promise.all([
          db.from('learning_rate_limits').select('key').eq('key',canaryPrefix+':closed').maybeSingle(),
          db.from('learning_rate_limits').select('key').eq('key',canaryPrefix+':luna-pdf').maybeSingle(),
        ]);
        if(closed.error||claimed.error) throw closed.error||claimed.error;
        liveApproved=!closed.data&&!claimed.data;
      }
      const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
      const hasGemini = Boolean(geminiKey && geminiKey !== 'your-gemini-api-key-here');
      return json({provider:'openai',configured:!!process.env.OPENAI_API_KEY,liveApproved,
        verifyApproved:!!process.env.OPENAI_API_KEY && process.env.LOCKDIN_OPENAI_LIVE_APPROVED==='true',
        hybridGeminiConfigured:hasGemini,
        hybridGeminiApproved:process.env.LOCKDIN_GEMINI_STUDENT_HYBRID_APPROVED==='true',
        geminiModels:models,
        fixtures:openAIAcademicFixtures
          .filter(({id})=>openAIAcademicRunFixtures.includes(id))
          .map(({id,title,model,ceiling,expected})=>({id,task:title,model,ceiling,expected}))});
    }
    if(provider()==='openai'){
      const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
      const hasGemini = Boolean(geminiKey && geminiKey !== 'your-gemini-api-key-here');
      return json({provider:'openai',configured:!!process.env.OPENAI_API_KEY,liveApproved:false,verifyApproved:false,
        hybridGeminiConfigured:hasGemini,
        hybridGeminiApproved:process.env.LOCKDIN_GEMINI_STUDENT_HYBRID_APPROVED==='true',
        geminiModels:models,fixtures:[]});
    }
    testSettings();
    const configured=process.env.GEMINI_MODEL?.trim() || models[0];
    return json({
      fixtures:academicFixtures.map(({id,task,expected})=>({id,task,expected})),
      baseline:models.find(model=>model===configured) ?? 'unknown',
    });
  } catch(error) {return failure(error);}
}

export async function POST(request:Request) {
  try {
    const {db}=await adminContext(request);
    const input=await body(request,4096);
    const openAICanaryMode=input.mode==='openai-models'||input.mode==='openai-benchmark'||input.mode==='openai-verify';
    if(provider()==='openai' && (input.mode==='model-catalog' || input.mode==='gemini-hybrid-probe')) {
      const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';
      if(!geminiKey || geminiKey==='your-gemini-api-key-here')
        throw new LearningError(503,'Configure GEMINI_API_KEY first to inspect Gemini models.');
      if(input.mode==='model-catalog') {
        await rateLimit(db,'ai-model-catalog',3,60);
        const response=await lookup(geminiKey,'?pageSize=1000',request.signal);
        const payload=response?.ok?await response.json().catch(()=>null):null;
        const listed=(Array.isArray(payload?.models)?payload.models:[]).flatMap((model: {name?:unknown;supportedGenerationMethods?:unknown})=>
          model && typeof model.name==='string' && /^models\/gemini-[a-z0-9.-]{1,90}$/.test(model.name)
          && Array.isArray(model.supportedGenerationMethods) && model.supportedGenerationMethods.includes('generateContent')
            ? [model.name.slice(7)] : []);
        return json({catalog:{http:response?.status??null,listed,complete:!!payload&&!payload.nextPageToken}});
      }
      await rateLimit(db,'ai-gemini-hybrid-probe',3,60);
      const probed = await Promise.all(models.map(async model => {
        const started = performance.now();
        const response = await lookup(geminiKey, '/' + encodeURIComponent(model), request.signal);
        const elapsedMs = Math.round(performance.now() - started);
        const metadata = response?.ok ? await response.json().catch(() => null) : null;
        const available = metadata?.supportedGenerationMethods?.includes('generateContent') === true;
        return { model, available, http: response?.status ?? null, elapsedMs };
      }));
      return json({ models: probed });
    }
    if(provider()==='openai'||openAICanaryMode){
      const key=process.env.OPENAI_API_KEY;
      if(!openAIStagingProject()||!key) throw new LearningError(503,'Configure the restricted staging OpenAI key first.');
      if(input.mode==='openai-models'){
        await rateLimit(db,'ai-openai-models',3,60);
        const client=new OpenAI({apiKey:key,baseURL:'https://api.openai.com/v1',maxRetries:0,timeout:8000,logLevel:'off'});
        const models=await Promise.all(openAIModels.map(async model=>{
          try {await client.models.retrieve(model,{signal:request.signal});return {model,available:true,http:200};}
          catch(error){return {model,available:false,http:error instanceof OpenAI.APIError?error.status??null:null};}
        }));
        return json({models});
      }
      if(input.mode==='openai-verify'){
        if(process.env.LOCKDIN_OPENAI_LIVE_APPROVED!=='true')
          throw new LearningError(403,'Live OpenAI testing has not been approved.');
        await rateLimit(db,'ai-openai-verify',5,300);
        const runToken=Date.now();
        const outputs=[];
        for(const fixtureId of ['luna-pdf','terra-numerical']){
          const fixture=openAIAcademicCase(fixtureId)!;
          const opId=stableAIId(`openai-verify:${fixture.id}:${runToken}`);
          const operation=aiOperation(db,null,'evaluation',opId,'openai-verify',{provider:'openai',canaryRun:'admin-verify'});
          try {
            const result=await operation.generate(fixture.task as 'study-basic'|'study-advanced',
              {prompt:fixture.prompt,evaluationModel:fixture.model as Model,responseSchema:fixture.schema,maxOutputTokens:fixture.output},
              {signal:request.signal});
            await operation.complete();
            const saved=await db.from('ai_gateway_operations')
              .select('ai_gateway_attempts(http_status,latency_ms,input_tokens,cached_tokens,visible_tokens,thinking_tokens,total_tokens,exact_usage,standard_inr)')
              .eq('owner','admin:openai-verify').eq('feature','evaluation').eq('request_id',opId).maybeSingle();
            const attempt=saved.data?.ai_gateway_attempts?.[0];
            const answer=result.text.replaceAll(key.trim(),'[redacted]');
            const parsed=parseFormat(answer);
            const score=checkOpenAIAcademicCase(fixture.id,answer);
            outputs.push({model:fixture.model,available:true,suite:true,formatValid:parsed,firstMs:result.firstMs,response:answer,
              ...(attempt?{diagnostics:{http:attempt.http_status,latency:attempt.latency_ms,finishReason:'completed',
                costInr:attempt.standard_inr,
                usage:attempt.exact_usage?{input:attempt.input_tokens,cached:attempt.cached_tokens,visible:attempt.visible_tokens,thinking:attempt.thinking_tokens,total:attempt.total_tokens}:null}}:{}),
              score});
          } catch(error) {
            const providerError=error as {status?:number;providerCode?:string};
            outputs.push({model:fixture.model,available:true,error:error instanceof LearningError?error.message:geminiFailure(error).code,
              providerCode:providerError.providerCode??null});
          }
        }
        return json({outputs,expected:'Both gpt-6-luna (luna-pdf) and gpt-6.1-terra (terra-numerical) verified via OpenAI Responses API.'});
      }
      const fixture=openAIAcademicCase(input.fixture);
      if(input.mode!=='openai-benchmark'||!fixture||input.model!==fixture.model||!members(openAIModels,input.model))
        throw new LearningError(400,'Choose a supported OpenAI benchmark.');
      const model=input.model;
      if(!liveCanaryApproved())
        throw new LearningError(403,'Live OpenAI testing has not been approved.');
      if(!openAIAcademicRunFixtures.includes(fixture.id))
        throw new LearningError(403,'Only the approved Stage A fixture is permitted in this run.');
      const task=fixture.task;
      if(!members(['study-basic','quiz','study-advanced','rescue-grading'] as const,task))
        throw new LearningError(400,'Invalid benchmark task.');
      const closed = await db.from('learning_rate_limits').select('key').eq('key',canaryPrefix+':closed').maybeSingle();
      if(closed.error) throw closed.error;
      if(closed.data) throw new LearningError(409,'This academic run is closed.');
      const claim = await db.from('learning_rate_limits').insert({
        key:canaryPrefix+':'+fixture.id,window_start:'infinity',attempts:1,
      });
      if(claim.error?.code==='23505') throw new LearningError(409,'This fixture has already been claimed for this run.');
      if(claim.error) throw claim.error;
      const id=stableAIId(canaryPrefix+':'+fixture.id);
      const operation=aiOperation(db,null,'evaluation',id,'openai-academic',{
        provider:'openai',canaryRun:openAIAcademicRun,
      });
      try {
        const result=await operation.generate(task,
          {prompt:fixture.prompt,evaluationModel:model,responseSchema:fixture.schema,maxOutputTokens:fixture.output},{signal:request.signal});
        await operation.complete();
        if (openAIAcademicRunFixtures.length === 1) {
          const closeRun = await db.from('learning_rate_limits').upsert({
            key:canaryPrefix+':closed',window_start:'infinity',attempts:1,
          },{onConflict:'key',ignoreDuplicates:true});
          if (closeRun.error) console.warn('Failed to auto-close single-request academic run', { code: closeRun.error.code });
        }
        const saved=await db.from('ai_gateway_operations').select('ai_gateway_attempts(http_status,latency_ms,input_tokens,cached_tokens,visible_tokens,thinking_tokens,total_tokens,exact_usage,standard_inr)')
          .eq('owner','admin:openai-academic').eq('feature','evaluation').eq('request_id',id).maybeSingle();
        const attempt=saved.data?.ai_gateway_attempts?.[0];
        const answer=result.text.replaceAll(key.trim(),'[redacted]');
        const parsed = parseFormat(answer);
        const quiz = fixture.id === 'luna-quiz' && parsed ? readQuiz(JSON.parse(answer).questions,3) : null;
        const score = checkOpenAIAcademicCase(fixture.id,answer);
        if (fixture.id === 'luna-quiz' && score) {
          score.checks.quizArena = Boolean(quiz?.every(question => !question.general));
          score.passed += Number(score.checks.quizArena);
          score.total += 1;
        }
        return json({outputs:[{model,available:true,suite:true,formatValid:parsed,firstMs:result.firstMs,
          response:answer, ...(attempt?{diagnostics:{http:attempt.http_status,latency:attempt.latency_ms,finishReason:'completed',
            costInr:attempt.standard_inr,
            usage:attempt.exact_usage?{input:attempt.input_tokens,cached:attempt.cached_tokens,visible:attempt.visible_tokens,thinking:attempt.thinking_tokens,total:attempt.total_tokens}:null}}:{}),
          score}],expected:fixture.expected});
      } catch(error) {
        if(error instanceof LearningError) throw error;
        const providerError = error as { status?: number; providerCode?: string };
        if ([401,403,429].includes(providerError.status ?? 0)) {
          const stop = await db.from('learning_rate_limits').upsert({
            key:canaryPrefix+':closed',window_start:'infinity',attempts:1,
          },{onConflict:'key',ignoreDuplicates:true});
          if (stop.error) throw stop.error;
        }
        return json({outputs:[{model,available:true,error:geminiFailure(error).code,
          providerCode:providerError.providerCode ?? null}],expected:fixture.expected});
      }
    }
    const key=testSettings();
    if(input.mode==='model-catalog'){
      await rateLimit(db,'ai-model-catalog',3,60);
      const response=await lookup(key,'?pageSize=1000',request.signal);
      const payload=response?.ok?await response.json().catch(()=>null):null;
      const listed=(Array.isArray(payload?.models)?payload.models:[]).flatMap((model: {name?:unknown;supportedGenerationMethods?:unknown})=>
        model && typeof model.name==='string' && /^models\/gemini-[a-z0-9.-]{1,90}$/.test(model.name)
        && Array.isArray(model.supportedGenerationMethods) && model.supportedGenerationMethods.includes('generateContent')
          ? [model.name.slice(7)] : []);
      return json({catalog:{http:response?.status??null,listed,complete:!!payload&&!payload.nextPageToken}});
    }
    const compareTransports=input.mode==='flash-transport';
    const compareCandidate=input.mode==='candidate';
    const suite=input.mode==='academic-suite';
    const fixture=academicFixtures.find(item=>item.id===(compareTransports||compareCandidate||suite?'accounting-reasoning':input.fixture));
    if(!fixture) throw new LearningError(400,'Choose a synthetic academic fixture.');
    if(compareCandidate||suite){
      const model=suite&&input.model===models[1]?models[1]:candidate;
      const config=await readGatewayConfig(db);
      if(config.tier!=='free'||config.pause||config.disabledModels.some(disabled=>disabled===model)||config.tasks[fixture.task]?.enabled===false)
        throw new LearningError(403,'This Free Tier diagnostic is unavailable.');
      const started=performance.now();
      const response=await lookup(key,'/'+model,request.signal);
      const probe={http:response?.status??null,elapsedMs:Math.round(performance.now()-started)};
      const metadata=response?.ok?await response.json().catch(()=>null):null;
      const available=metadata?.supportedGenerationMethods?.includes('generateContent')===true;
      const mode={model,transport:'unary',probe,available,suite};
      if(!available) return json({outputs:[mode]});
      await rateLimit(db,suite?'ai-academic-suite-v1:'+model:'ai-free-tier-candidate',1,86400);
      let diagnostics:Diagnostics|undefined;
      try {
        const result=await streamStudyContent({
          apiKey:key,model,prompt:suite?academicSuite.prompt:fixture.prompt,maxOutputTokens:suite?3200:2000,thinkingLevel:'LOW',
          studio:true,fallback:false,beforeAttempt:aiReservation(db,null),
        },{
          signal:request.signal,limits:generationLimits,transport:'unary',
          observe:observation=>{diagnostics=safeDiagnostics(observation);},
        });
        const answer=result.text.replaceAll(key.trim(),'[redacted]');
        return json({outputs:[{...mode,formatValid:parseFormat(answer),firstMs:result.firstMs,response:answer,diagnostics,
          ...(suite?{score:scoreAcademicSuite(answer)}:{})}]});
      }catch(error){
        return json({outputs:[{...mode,error:error instanceof LearningError?error.code:geminiFailure(error).code,diagnostics}]});
      }
    }
    await rateLimit(db,compareTransports?'ai-flash-transport':'ai-academic-evaluation',compareTransports?1:3,compareTransports?3600:60);
    const planned: {model:typeof models[number];transport:'stream'|'unary'}[]=compareTransports
      ? [{model:models[0],transport:'stream'},{model:models[0],transport:'unary'}]
      : models.map(model=>({model,transport:'stream'}));
    const probes=new Map<string,{http:number|null;elapsedMs:number}>();
    const outputs=[];
    for(const {model,transport} of planned){
      if(request.signal.aborted) break;
      let probe=probes.get(model);
      if(!probe){
        const started=performance.now();
        const response=await lookup(key,'/'+encodeURIComponent(model),request.signal);
        probe={http:response?.status??null,elapsedMs:Math.round(performance.now()-started)};
        probes.set(model,probe);
        void response?.body?.cancel().catch(()=>{});
      }
      const mode=compareTransports?{transport,probe}:{};
      if(probe.http!==200){outputs.push({model,available:false,status:probe.http,...mode});continue;}
      const id=stableAIId(compareTransports?'flash-transport-v1:'+transport:'academic-fixture-v1:'+model+':'+fixture.id);
      const operation=aiOperation(db,null,'evaluation',id,'academic-fixtures');
      let diagnostics:Diagnostics|undefined;
      try {
        const result=await operation.generate(fixture.task,{
          prompt:fixture.prompt,evaluationModel:model,maxOutputTokens:2000,fallback:false,
        },{
          signal:request.signal,
          limits:generationLimits,
          transport,
          observe:observation=>{diagnostics=safeDiagnostics(observation);},
        });
        // A malformed result is evidence too and should not be automatically regenerated.
        await operation.complete();
        const answer=result.text.replaceAll(key.trim(),'[redacted]');
        outputs.push({model,available:true,formatValid:parseFormat(answer),firstMs:result.firstMs,response:answer,diagnostics,...mode});
      } catch(error) {
        const code=error instanceof LearningError?error.code:geminiFailure(error).code;
        outputs.push({model,available:true,error:code,diagnostics,...mode});
        if(compareTransports && code==='AI_QUOTA_EXCEEDED') break;
      }
    }
    return json({fixture:fixture.id,expected:fixture.expected,outputs});
  }catch(error){return failure(error);}
}
