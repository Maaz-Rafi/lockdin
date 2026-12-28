import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { stableUuid } from '@/lib/learning/stable-uuid';
import { canOpen, type TutorAccess } from './access';
import { TUTOR_CHAPTER_XP, TUTOR_TOPIC_XP } from '@/lib/xp/pot.mjs';
import { MAX_TOPICS } from './generate-helpers.mjs';
import type { Earned, SessionState } from './types';

/** Nobody gets through a quiz faster than this, so a quicker claim waits for the next save. */
const MIN_TOPIC_MS = 20000;

const NOTHING: Earned = { xp: 0, topics: [], chapters: [], bonus: [] };
const doneIn = (state: SessionState | null | undefined) =>
  Object.entries(state?.topics ?? {}).filter(([, topic]) => topic.done).map(([id]) => id);

/** Every topic this student has finished, on any of their boards. */
export const finishedTopics = (states: Array<SessionState | null | undefined>) => new Set(states.flatMap(doneIn));

/**
 * Gives 20 XP for each newly finished topic, and 50 more with the chapter ticked off when all its topics are done.
 * XP belongs to the topic's place in the chapter, not to one version of the lesson, so repeating a topic
 * or a rewritten chapter never pays twice. Returns what to show, and the topics that are dealt with.
 */
export async function creditTopics(
  db: SupabaseClient, studentId: string, startedAt: string, state: SessionState, credited: string[], access: () => Promise<TutorAccess>,
): Promise<{ earned: Earned; credited: string[] }> {
  const done = doneIn(state);
  const fresh = done.filter((id) => !credited.includes(id));
  if (!fresh.length || Date.now() - Date.parse(startedAt) < done.length * MIN_TOPIC_MS) return { earned: NOTHING, credited };
  const [plan, topics] = await Promise.all([
    access(),
    db.from('tutor_topics').select('id, unit_id, position, version').in('id', fresh),
  ]);
  if (topics.error) return { earned: NOTHING, credited };
  const mine = (topics.data ?? []).filter((topic) => canOpen(plan, topic));
  if (!mine.length) return { earned: NOTHING, credited: [...credited, ...fresh] };

  const awards = new Map(mine.filter((topic) => topic.position <= MAX_TOPICS).map((topic) => [stableUuid(`tutor:${topic.unit_id}:${topic.position}`), topic.id as string]));
  const paid = awards.size
    ? await db.from('student_xp_awards').upsert(
        [...awards.keys()].map((source_id) => ({ kind: 'mission', source_id, student_id: studentId, points: TUTOR_TOPIC_XP })),
        { onConflict: 'kind,source_id,student_id', ignoreDuplicates: true },
      ).select('source_id')
    : { data: [], error: null };
  if (paid.error) return { earned: NOTHING, credited };
  const paidTopics = (paid.data ?? []).flatMap((row) => awards.get(String(row.source_id)) ?? []);
  const chapters = await completeChapters(db, studentId, [...credited, ...fresh], [...new Set(mine.map((topic) => topic.unit_id as string))], plan);
  // A chapter that could not be saved is tried again with the next save.
  const topicXp = paidTopics.length * TUTOR_TOPIC_XP;
  if (!chapters) return { earned: { xp: topicXp, topics: paidTopics, chapters: [], bonus: [] }, credited };
  return {
    earned: { xp: topicXp + chapters.bonus.length * TUTOR_CHAPTER_XP, topics: paidTopics, ...chapters },
    credited: [...credited, ...fresh],
  };
}

/** Marks chapters complete on the whole site and pays their bonus once. Returns the ones that are new, or null when it failed. */
async function completeChapters(db: SupabaseClient, studentId: string, here: string[], unitIds: string[], access: TutorAccess) {
  const [chapters, topics, boards, marked] = await Promise.all([
    db.from('tutor_chapters').select('unit_id, live_version').in('unit_id', unitIds).not('live_version', 'is', null),
    db.from('tutor_topics').select('id, unit_id, position, version').in('unit_id', unitIds).limit(1000),
    db.from('tutor_sessions').select('state').eq('student_id', studentId).limit(100),
    db.from('student_chapter_progress').select('chapter_id').eq('student_id', studentId).eq('manually_completed', true).in('chapter_id', unitIds),
  ]);
  if (chapters.error || topics.error || boards.error || marked.error) return null;
  // Only topics the server has already accepted, never what a browser merely said on another board.
  const done = new Set([...here, ...(boards.data ?? []).flatMap((row) => (row.state as SessionState).credited ?? [])]);
  const already = new Set((marked.data ?? []).map((row) => row.chapter_id as string));
  const finished = (chapters.data ?? []).filter((chapter) => {
    const live = (topics.data ?? []).filter((topic) => topic.unit_id === chapter.unit_id && topic.version === chapter.live_version);
    return live.length > 0 && live.every((topic) => done.has(topic.id) && canOpen(access, topic));
  }).map((chapter) => chapter.unit_id as string);
  if (!finished.length) return { chapters: [], bonus: [] };
  const awards = new Map(finished.map((unit) => [stableUuid(`tutor-chapter:${unit}`), unit]));
  const paid = await db.from('student_xp_awards').upsert(
    [...awards.keys()].map((source_id) => ({ kind: 'mission', source_id, student_id: studentId, points: TUTOR_CHAPTER_XP })),
    { onConflict: 'kind,source_id,student_id', ignoreDuplicates: true },
  ).select('source_id');
  const bonus = (paid.data ?? []).flatMap((row) => awards.get(String(row.source_id)) ?? []);
  const complete = finished.filter((unit) => !already.has(unit));
  if (!complete.length) return { chapters: [], bonus };
  const { error } = await db.from('student_chapter_progress').upsert(
    complete.map((chapter_id) => ({
      student_id: studentId, chapter_id, manually_completed: true, completed_by_source: 'ai_tutor', updated_at: new Date().toISOString(),
    })),
    { onConflict: 'student_id,chapter_id' },
  );
  return error ? null : { chapters: complete, bonus };
}
