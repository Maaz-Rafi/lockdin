import { academicFixtures } from '@/lib/ai/academic-fixtures';
import { models } from '@/lib/ai/config';
import { aiOperation, stableAIId } from '@/lib/ai/gateway';
import { adminContext, body, failure, json, LearningError, rateLimit } from '@/lib/learning/server';

export const maxDuration = 120;

function testSettings() {
  const apiKey=process.env.GEMINI_API_KEY;
  if (process.env.VERCEL_ENV!=='preview' || process.env.LOCKDIN_AI_FREE_TEST_CONFIRMED!=='true' ||
      process.env.NEXT_PUBLIC_SUPABASE_URL!=='https://hlhjukqalaprooxxqqje.supabase.co' || !apiKey)
    throw new LearningError(403,'Academic comparisons require the verified Free Tier staging configuration.');
  return apiKey;
}

export async function GET(request:Request) {
  try {
    await adminContext(request);
    testSettings();
    return json({fixtures:academicFixtures.map(({id,task,expected})=>({id,task,expected}))});
  } catch(error) {return failure(error);}
}

export async function POST(request:Request) {
  try {
    const {db}=await adminContext(request);
    const key=testSettings();
    const input=await body(request,4096);
    const fixture=academicFixtures.find(item=>item.id===input.fixture);
    if(!fixture) throw new LearningError(400,'Choose a synthetic academic fixture.');
    await rateLimit(db,'ai-academic-evaluation',3,60);
    const outputs=[];
    for(const model of models){
      const probe=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model), {
        headers:{'x-goog-api-key':key},redirect:'error',cache:'no-store',signal:AbortSignal.any([request.signal,AbortSignal.timeout(8000)]),
      }).catch(()=>null);
      if(!probe?.ok){outputs.push({model,available:false,status:probe?.status??null});continue;}
      await probe.body?.cancel().catch(()=>{});
      const id=stableAIId('academic-fixture-v1:'+model+':'+fixture.id);
      const operation=aiOperation(db,null,'evaluation',id,'academic-fixtures');
      try {
        const result=await operation.generate(fixture.task,{
          prompt:fixture.prompt,evaluationModel:model,maxOutputTokens:2000,fallback:false,
        },{signal:request.signal,limits:{first:18000,primary:30000,combined:30000}});
        let formatValid=false;
        try {const parsed=JSON.parse(result.text);formatValid=!!parsed&&typeof parsed==='object';} catch {}
        // A malformed result is evidence too and should not be automatically regenerated.
        await operation.complete();
        outputs.push({model,available:true,formatValid,firstMs:result.firstMs,response:result.text});
      } catch(error) {
        outputs.push({model,available:true,error:error instanceof LearningError?error.code:'AI_PROVIDER_ERROR'});
      }
    }
    return json({fixture:fixture.id,expected:fixture.expected,outputs});
  }catch(error){return failure(error);}
}
