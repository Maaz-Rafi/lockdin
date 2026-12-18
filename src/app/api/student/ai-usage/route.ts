import { computeAllowanceProgressPct } from '@/lib/ai/allowance-scale.mjs';
import { getStudentAIAvailability, quotaEnforcementEnabled } from '@/lib/ai/gateway';
import { failure, json, studentContext } from '@/lib/learning/server';
import { provider, providerStatus } from '@/lib/ai/provider';

export async function GET() {
  try {
    const {db,profile}=await studentContext();
    const openAI=provider()==='openai';
    const [{data,error}, availability]=await Promise.all([
      db.rpc(openAI?'ai_openai_student_usage':'ai_gateway_student_usage',{p_student:profile.id}),
      getStudentAIAvailability(db, profile.id),
    ]);
    if(openAI&&!error&&!data)return json({tier:'free',resetAt:null,usage:{},targets:{},mode:'unavailable',allowanceUsedPct:0,availability});
    if (error || !data) throw new Error('AI usage unavailable');
    const { configuredEnforce, spentInr, spendCapInr, costInr, ...safeUsage } = data as Record<string, unknown>;
    void configuredEnforce;
    void costInr;
    const allowanceUsedPct = computeAllowanceProgressPct(spentInr, spendCapInr);
    return json({
      ...safeUsage,
      allowanceUsedPct,
      mode: configuredEnforce && (openAI ? providerStatus().isConfigured : quotaEnforcementEnabled()) ? 'enforced' : 'shadow',
      availability,
    });
  } catch (error) { return failure(error); }
}
