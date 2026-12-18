import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export type LastActivityType = 'document' | 'guide_concept' | 'quiz' | 'session';

export interface RecordLastActivityInput {
  activityType: LastActivityType;
  resourceId?: string | null;
  sessionId?: string | null;
  subjectId?: string | null;
  chapterId?: string | null;
  topicId?: string | null;
  pageNumber?: number | null;
  stepKey?: string | null;
  title: string;
  subtitle?: string;
  href: string;
  metadata?: Record<string, unknown>;
}

const VALID_TYPES = new Set<LastActivityType>(['document', 'guide_concept', 'quiz', 'session']);

export function normalizeSafeHref(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/subjects';
  return trimmed.slice(0, 320);
}

export async function recordLastActivity(
  db: SupabaseClient,
  userId: string,
  input: RecordLastActivityInput,
): Promise<{ ok: boolean }> {
  if (!userId || !VALID_TYPES.has(input.activityType)) return { ok: false };
  const pageNumber =
    typeof input.pageNumber === 'number' && Number.isFinite(input.pageNumber) && input.pageNumber >= 1
      ? Math.min(2000, Math.round(input.pageNumber))
      : null;

  const { error } = await db.from('student_last_activity').upsert(
    {
      user_id: userId,
      activity_type: input.activityType,
      resource_id: input.resourceId ?? null,
      session_id: input.sessionId ?? null,
      subject_id: input.subjectId ?? null,
      chapter_id: input.chapterId ?? null,
      topic_id: input.topicId ?? null,
      page_number: pageNumber,
      step_key: input.stepKey ? String(input.stepKey).slice(0, 80) : null,
      title: String(input.title || 'Continue studying').slice(0, 180),
      subtitle: String(input.subtitle || '').slice(0, 240),
      href: normalizeSafeHref(input.href),
      metadata: input.metadata ?? {},
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );

  if (error) {
    return { ok: false };
  }
  return { ok: true };
}

export async function recordLastActivityBestEffort(
  db: SupabaseClient,
  userId: string,
  input: RecordLastActivityInput,
): Promise<void> {
  try {
    await recordLastActivity(db, userId, input);
  } catch {
    // Non-blocking activity tracking must never break core study flows
  }
}
