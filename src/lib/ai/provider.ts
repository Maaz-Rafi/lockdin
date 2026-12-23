import 'server-only';
import { geminiFailure } from '@/lib/gemini/failure.mjs';

export function provider() {
  return process.env.LOCKDIN_AI_PROVIDER || 'gemini';
}

export function openAIStagingProject() {
  return process.env.VERCEL_ENV==='preview' &&
    process.env.NEXT_PUBLIC_SUPABASE_URL==='https://hlhjukqalaprooxxqqje.supabase.co';
}

export function openAIAllowedEnvironment() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return (
    (process.env.VERCEL_ENV === 'preview' && url === 'https://hlhjukqalaprooxxqqje.supabase.co') ||
    (process.env.VERCEL_ENV === 'production' && url === 'https://cbspfkhtjigovxjhfrst.supabase.co')
  );
}

export function providerStatus() {
  if (provider()==='openai') {
    return {isConfigured:openAIAllowedEnvironment() && process.env.LOCKDIN_OPENAI_LIVE_APPROVED==='true' && !!process.env.OPENAI_API_KEY,
      model:'gpt-6-luna'};
  }
  return {isConfigured:provider()==='gemini' && !!process.env.GEMINI_API_KEY &&
    process.env.GEMINI_API_KEY!=='your-gemini-api-key-here',
    model:process.env.GEMINI_MODEL || 'gemini-3.8-flash'};
}

export function providerFailure(error:unknown) {
  const issue=geminiFailure(error);
  if(provider()!=='openai')return issue;
  const messages:Record<string,string>={
    AI_TIMEOUT:'The AI service timed out. Please try again.',
    AI_MODEL_UNAVAILABLE:'This AI model is temporarily unavailable.',
    AI_QUOTA_EXCEEDED:'AI capacity is currently limited. Try again after the allowance resets.',
    AI_BUSY:'Lots of people are studying right now. Try again in a few seconds.',
    AI_OUTPUT_LIMIT:'The response exceeded its size limit. Try a smaller request.',
    AI_RESPONSE_BLOCKED:'The AI service could not answer this request. Try rephrasing it.',
  };
  return {...issue,message:messages[issue.code]??'The AI service could not complete this request. Please try again shortly.'};
}
