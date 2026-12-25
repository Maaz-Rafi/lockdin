import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';

/** Premium (or a running free launch) opens every lesson. Everyone else gets the first topic of one chapter they pick. */
export type TutorAccess = { premium: boolean; freeUnit: string | null };

export const canOpen = (access: TutorAccess, topic: { unit_id: string; position: number }) =>
  access.premium || (topic.position === 1 && topic.unit_id === access.freeUnit);

export const premiumOnly = (message = 'This lesson is part of Premium. Get Premium to open every lesson.') =>
  new LearningError(403, message, 'SUBSCRIPTION_REQUIRED');

export async function tutorAccess(db: SupabaseClient, studentId: string, paid: boolean): Promise<TutorAccess> {
  if (paid) return { premium: true, freeUnit: null };
  const { data, error } = await db.from('tutor_free_lessons').select('unit_id').eq('student_id', studentId).maybeSingle();
  if (error) throw new LearningError(503, 'Your lessons could not be checked. Please try again.');
  return { premium: false, freeUnit: (data?.unit_id as string | undefined) ?? null };
}

/** Uses the one free lesson on this chapter. Two taps at once still give one chapter. */
export async function claimFreeLesson(db: SupabaseClient, studentId: string, unitId: string): Promise<TutorAccess> {
  const { error } = await db.from('tutor_free_lessons').upsert({ student_id: studentId, unit_id: unitId }, { onConflict: 'student_id', ignoreDuplicates: true });
  if (error) throw new LearningError(503, 'Your free lesson could not be opened. Please try again.');
  return tutorAccess(db, studentId, false);
}
