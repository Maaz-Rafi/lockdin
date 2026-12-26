import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { normalizeUsage } from '@/lib/ai/usage.mjs';

/** Who pays for a call: one student (limited), or LOCKD.IN itself for a shared lesson. */
export type Payer = { student: string } | { shared: string };

export type Usage = { input: number; visible?: number; thinking?: number; cached?: number };

const date = (value: unknown) => {
  const at = new Date(String(value ?? ''));
  return Number.isNaN(at.getTime())
    ? 'next month'
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(at);
};

export function doubtLimitError(resetAt: unknown) {
  return new LearningError(
    429,
    `You have used up your doubt limit for this month. Every new doubt runs on a paid AI, so each student gets a fixed amount every month. It refills on ${date(resetAt)}. Lessons, quizzes and doubts somebody already asked still work.`,
    'TUTOR_DOUBT_LIMIT',
  );
}

/**
 * Books a call in the shared AI ledger before it happens and settles the real cost afterwards.
 * Returns null when the ledger will not allow it for a reason that is not the student's limit.
 */
export async function openCharge(
  db: SupabaseClient,
  payer: Payer,
  call: { task: string; model: string; input: number; output: number; kind?: 'primary' | 'fallback'; feature?: 'ai_tutor' | 'admin' },
) {
  const request = randomUUID();
  const common = {
    p_request: request,
    p_feature: call.feature ?? 'ai_tutor',
    p_task: call.task,
    p_model: call.model,
    p_kind: call.kind ?? 'primary',
    p_input: Math.max(1, Math.ceil(call.input)),
    p_output: Math.max(1, Math.ceil(call.output)),
  };
  const { data, error } = 'student' in payer
    ? await db.rpc('ai_student_reserve', { p_student: payer.student, ...common })
    : await db.rpc('ai_gateway_reserve', { p_student: null, p_owner: payer.shared, ...common, p_enforce: false });
  if (error) {
    console.warn('AI Tutor ledger unavailable', { code: error.code });
    return null;
  }
  if (data?.error === 'tutor_budget') throw doubtLimitError(data.resetAt);
  if (data?.error === 'budget')
    throw new LearningError(
      429,
      `You have used all your AI for this month across LOCKD.IN. It refills on ${date(data.resetAt)}. Lessons and quizzes here still work.`,
      'AI_QUOTA_EXCEEDED',
    );
  if (!data?.attempt) {
    console.warn('AI Tutor ledger said no', { task: call.task, model: call.model, reason: data?.error });
    return null;
  }
  const attempt = String(data.attempt);
  const started = performance.now();
  const dispatch = await db.rpc('ai_gateway_dispatch', { p_attempt: attempt });
  if (dispatch.error || dispatch.data !== true) return null;
  let settled = false;
  return async (status: 'success' | 'failed' | 'timeout', usage?: Usage, http: number | null = null) => {
    if (settled) return;
    settled = true;
    const finish = await db.rpc('ai_gateway_finish', {
      p_attempt: attempt,
      p_status: status,
      p_http: http,
      p_latency: Math.round(performance.now() - started),
      p_usage: usage
        ? {
            input: Math.round(usage.input),
            visible: Math.round(usage.visible ?? 0),
            thinking: Math.round(usage.thinking ?? 0),
            cached: Math.round(usage.cached ?? 0),
            total: Math.round(usage.input + (usage.visible ?? 0) + (usage.thinking ?? 0)),
            exact: true,
          }
        : normalizeUsage(undefined),
    });
    if (finish.error) console.warn('AI Tutor cost was not settled', { code: finish.error.code });
  };
}
