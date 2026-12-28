import 'server-only';
import type { BattleState } from '@/lib/battle-types';
import { recordQuizOrBattleMasteryFeedback } from '@/lib/guide/content-server';
import type { StudentContext } from './server';

/** Feeds a finished 1v1 into topic mastery. Safe to call on every poll: each fight is recorded once per student. */
export async function syncBattleMastery(context: StudentContext, state: BattleState | null) {
  if (state?.status !== 'completed') return;
  const results = state.results ?? [];
  // A whole-subject fight has no chapter of its own, so use the chapters its questions came from.
  const chapterIds = state.chapter_id
    ? [state.chapter_id]
    : [...new Set(results.flatMap((result) => result.source?.chapter ?? []))];
  await recordQuizOrBattleMasteryFeedback(context.db, {
    userId: context.profile.id,
    sourceKind: 'battle_arena',
    sourceRef: state.id,
    subjectId: state.subject_id ?? null,
    chapterIds,
    // host_score and guest_score are points (100 per right answer), so count the right answers instead.
    score: results.filter((result) => result.choice === result.correct).length,
    total: state.question_count,
  }).catch(() => {});
}
