import { quotaEnforcementEnabled } from '@/lib/ai/gateway';
import { failure, json, studentContext } from '@/lib/learning/server';
import { provider, providerStatus } from '@/lib/ai/provider';

export async function GET() {
  try {
    const {db,profile}=await studentContext();
    const openAI=provider()==='openai';
    const {data,error}=await db.rpc(openAI?'ai_openai_student_usage':'ai_gateway_student_usage',{p_student:profile.id});
    if(openAI&&!error&&!data)return json({tier:'free',resetAt:null,usage:{},targets:{},mode:'unavailable'});
    if (error || !data) throw new Error('AI usage unavailable');
    const {configuredEnforce,...usage}=data;
    return json({...usage,mode:configuredEnforce && (openAI?providerStatus().isConfigured:quotaEnforcementEnabled()) ? 'enforced':'shadow'});
  } catch (error) { return failure(error); }
}
