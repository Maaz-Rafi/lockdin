import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { summarizeCanonicalProgress } from './progress.mjs';

export interface CanonicalChapterRow {
  subject_id: string;
  chapter_id: string;
  manually_completed: boolean;
  required_topics_count: number;
  locked_topics_count: number;
  topics_all_locked: boolean;
  chapter_completed: boolean;
  weight_total: number;
  weighted_mastery_sum: number;
  assessed_topics_count: number;
}

export async function getCanonicalChapterProgress(
  db: SupabaseClient,
  studentId: string,
  subjectId: string | null = null,
) {
  const { data, error } = await db.rpc('canonical_chapter_progress', {
    p_student: studentId,
    p_subject_id: subjectId,
  });

  if (!error && Array.isArray(data)) {
    const chapters = data as CanonicalChapterRow[];
    const summary = summarizeCanonicalProgress(chapters);
    return { chapters, summary };
  }

  // Fallback computation if RPC isn't yet deployed in a local preview DB
  const [{ data: units }, { data: manual }, { data: topicRows }, { data: masteryRows }, { data: topicProg }] =
    await Promise.all([
      subjectId
        ? db.from('units').select('id, subject_id').eq('subject_id', subjectId).eq('status', 'published')
        : db.from('units').select('id, subject_id').eq('status', 'published'),
      db.from('student_chapter_progress').select('chapter_id, manually_completed').eq('student_id', studentId),
      db
        .from('topics')
        .select('id, unit_id, exam_weightage, chapter_coverage, status')
        .in('status', ['approved', 'published']),
      db.from('topic_mastery').select('topic_id, mastery_score').eq('user_id', studentId),
      db.from('student_topic_progress').select('topic_id').eq('student_id', studentId),
    ]);

  const manualMap = new Map((manual ?? []).map((m) => [m.chapter_id, Boolean(m.manually_completed ?? true)]));
  const masteryMap = new Map((masteryRows ?? []).map((m) => [m.topic_id, Number(m.mastery_score ?? 0)]));
  const legacyTopics = new Set((topicProg ?? []).map((t) => t.topic_id));

  const chapters: CanonicalChapterRow[] = (units ?? []).map((u) => {
    const reqTopics = (topicRows ?? []).filter((t) => t.unit_id === u.id && !t.chapter_coverage);
    const lockedCount = reqTopics.filter(
      (t) => (masteryMap.get(t.id) ?? 0) >= 80 || legacyTopics.has(t.id),
    ).length;
    const manuallyCompleted = manualMap.get(u.id) ?? false;
    const allLocked = reqTopics.length > 0 && lockedCount === reqTopics.length;
    let weightTotal = 0;
    let weightedSum = 0;
    let assessedCount = 0;
    for (const t of reqTopics) {
      const mScore = masteryMap.get(t.id) ?? (legacyTopics.has(t.id) ? 100 : null);
      if (mScore !== null) {
        const w = Math.max(0.1, Number(t.exam_weightage ?? 1));
        weightTotal += w;
        weightedSum += w * mScore;
        assessedCount += 1;
      }
    }
    return {
      subject_id: u.subject_id,
      chapter_id: u.id,
      manually_completed: manuallyCompleted,
      required_topics_count: reqTopics.length,
      locked_topics_count: lockedCount,
      topics_all_locked: allLocked,
      chapter_completed: manuallyCompleted || allLocked,
      weight_total: weightTotal,
      weighted_mastery_sum: weightedSum,
      assessed_topics_count: assessedCount,
    };
  });

  return { chapters, summary: summarizeCanonicalProgress(chapters) };
}
