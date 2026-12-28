import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import type { XpSlip } from '@/lib/battle-types';
import { STAKE } from './pot.mjs';

/** Stops a student who cannot cover the pot, and tells them what is missing. The database checks again at the start. */
export async function requireStake(db: SupabaseClient, studentId: string) {
  const { data, error } = await db.rpc('student_xp_total', { p_student: studentId });
  if (error) throw error;
  const xp = Number(data ?? 0);
  if (xp < STAKE) {
    throw new LearningError(
      409,
      `You have ${xp} XP and a battle costs ${STAKE}. Earn ${STAKE - xp} more in a quiz or an AI Tutor topic, then come back swinging.`,
      'XP_TOO_LOW',
    );
  }
}

/** What a finished 1v1 did to each player's XP. Empty when it cannot be read, so the result still shows. */
export async function battleSlips(db: SupabaseClient, battleIds: string[], stakes: Map<string, number>) {
  const slips = new Map<string, XpSlip>();
  if (!battleIds.length) return slips;
  const { data } = await db.from('student_xp_awards').select('source_id, student_id, points, answers').eq('kind', 'battle').in('source_id', battleIds);
  for (const row of data ?? []) {
    const stake = stakes.get(String(row.source_id)) ?? 0;
    slips.set(`${row.source_id}:${row.student_id}`, { stake, answers: row.answers, total: row.points, prize: row.points - row.answers + stake });
  }
  return slips;
}
