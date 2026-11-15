import { quotaEnforcementEnabled } from '@/lib/ai/gateway';
import { failure, json, studentContext } from '@/lib/learning/server';

export async function GET() {
  try {
    const {db,profile}=await studentContext();
    const {data,error}=await db.rpc('ai_gateway_student_usage',{p_student:profile.id});
    if (error || !data) throw new Error('AI usage unavailable');
    const {configuredEnforce,...usage}=data;
    return json({...usage,mode:configuredEnforce && quotaEnforcementEnabled() ? 'enforced':'shadow'});
  } catch (error) { return failure(error); }
}
