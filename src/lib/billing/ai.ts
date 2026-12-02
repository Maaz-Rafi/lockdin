
import 'server-only';

import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { readAdultAIEligibility, readStudentAIEligibility } from '@/lib/ai/adult-eligibility.mjs';
import { isApprovedSourceModeEnabled } from '@/lib/ai/student-runtime-policy.mjs';

export function syntheticAI() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  return process.env.MEMBERSHIP_AI_MODE === 'synthetic' &&
    (process.env.VERCEL_ENV === 'preview' && url === 'https://hlhjukqalaprooxxqqje.supabase.co' ||
    process.env.NODE_ENV !== 'production' && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url));
}

export function sourceOnlyAI() {
  return isApprovedSourceModeEnabled({
    mode: process.env.MEMBERSHIP_AI_MODE,
    eligibilityConfirmed: process.env.MEMBERSHIP_AI_ELIGIBILITY_CONFIRMED === 'true',
    sourceModeApproved: process.env.MEMBERSHIP_AI_PUBLIC_SOURCES_APPROVED === 'true',
    publicSources: process.env.MEMBERSHIP_AI_PUBLIC_SOURCES,
    vercelEnv: process.env.VERCEL_ENV,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  });
}

export function publicAIPermission(id: string, version: string | null, text?: string) {
  if (!sourceOnlyAI()) return false;
  const fingerprint = version ?? createHash('sha256').update(text ?? '').digest('hex');
  return (process.env.MEMBERSHIP_AI_PUBLIC_SOURCES || '').split(',').some(entry => entry.trim() === id + ':' + fingerprint);
}

export function requireSyntheticAI(student?: string) {
  const allowed = (process.env.MEMBERSHIP_AI_STAGING_USERS || '').split(',').map(value => value.trim());
  if (!syntheticAI() || (student && process.env.VERCEL_ENV === 'preview' && !allowed.includes(student))) {
    throw new LearningError(503, 'This AI tool is currently unavailable. Your saved study work is still available.', 'AI_DISABLED');
  }
}

export async function requireAdultAIStudent(db: SupabaseClient, student: string) {
  const result = await readAdultAIEligibility(db, student);
  if (result.state === 'unavailable')
    throw new LearningError(503, 'Adult eligibility could not be verified for this account.', 'AI_ADULT_ELIGIBILITY_UNAVAILABLE');
  if (!result.eligible)
    throw new LearningError(403, 'AI tools require administrator adult-eligibility verification for this account.', 'AI_ADULT_VERIFICATION_REQUIRED');
}

export async function requireStudentAIEligibility(db: SupabaseClient, student: string): Promise<{ pathway: 'adult' | 'minor' }> {
  const result = await readStudentAIEligibility(db, student, {
    minorPolicyApproved: process.env.LOCKDIN_OPENAI_MINOR_POLICY_APPROVED === 'true',
    zdrConfirmed: process.env.LOCKDIN_OPENAI_ZDR_CONFIRMED === 'true',
    collegeCohortApproved: process.env.LOCKDIN_OPENAI_COLLEGE_COHORT_APPROVED === 'true',
  });
  if (result.state === 'unavailable') {
    throw new LearningError(503, result.reason ?? 'Account eligibility could not be verified.', result.code ?? 'AI_ADULT_ELIGIBILITY_UNAVAILABLE');
  }
  const pathway = result.pathway === 'adult' ? 'adult' : result.pathway === 'minor' ? 'minor' : null;
  if (!result.eligible || !pathway) {
    const status = result.code === 'AI_MINOR_ZDR_REQUIRED' ? 503 : 403;
    throw new LearningError(status, result.reason ?? 'AI tools are not enabled for this account.', result.code ?? 'AI_ELIGIBILITY_REQUIRED');
  }
  return { pathway };
}

export function aiReservation(db: SupabaseClient, student: string | null) {
  return async (prompt: string, outputTokens: number) => {
    const limits = [
      process.env.MEMBERSHIP_AI_USER_REQUESTS, process.env.MEMBERSHIP_AI_USER_TOKENS,
      process.env.MEMBERSHIP_AI_SHARED_REQUESTS, process.env.MEMBERSHIP_AI_SHARED_TOKENS,
    ].map(value => Number(value));
    if (limits.some(value => !Number.isSafeInteger(value) || value < 1 || value > 2_000_000_000))
      throw new LearningError(503, 'AI generation is unavailable until the administrator sets its usage budgets.', 'AI_DISABLED');
    const [userRequests, userTokens, sharedRequests, sharedTokens] = limits;
    const { data, error } = await db.rpc('membership_ai_reserve', {
      p_student: student, p_tokens: Buffer.byteLength(prompt, 'utf8') + outputTokens + 1024,
      p_user_requests: userRequests, p_user_tokens: userTokens,
      p_shared_requests: sharedRequests, p_shared_tokens: sharedTokens,
    });
    if (error) throw new LearningError(503, 'AI usage could not be verified.', 'AI_DISABLED');
    if (!data) throw new LearningError(429, 'The daily AI allowance has been reached. It resets at midnight IST.', 'AI_QUOTA_EXCEEDED');
  };
}
