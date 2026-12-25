import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { lunaReady } from './ai';
import { drawPicture } from './generate';
import { cleanLesson, speakable } from './lesson.mjs';
import { isId } from './server';
import type { Lesson } from './types';
import { voiceReady } from './voice';

const STALE_MS = 4 * 60 * 1000;
const problem = (message: string, status = 400) => new LearningError(status, message);

/** A run whose server restarted never says it failed, so a silent one is shown as stopped. */
const jobState = (row: { job_status: string; job_beat_at: string | null }) =>
  row.job_status === 'running' && Date.now() - Date.parse(row.job_beat_at ?? '') > STALE_MS ? 'failed' : row.job_status;

const voiceChars = (lesson: Lesson | null) =>
  lesson
    ? [...lesson.beats.map((beat) => beat.say), ...lesson.quiz.flatMap((item) => [item.q, item.right, item.wrong.say])]
        .reduce((sum, line) => sum + speakable(line).length, 0)
    : 0;

export async function adminOverview(db: SupabaseClient) {
  const [subjects, units, chapters, files, topics, config] = await Promise.all([
    db.from('subjects').select('id, name, semester').neq('status', 'archived').order('semester').order('sort_order'),
    db.from('units').select('id, name, unit_number, subject_id').neq('status', 'archived').order('sort_order').order('unit_number'),
    db.from('tutor_chapters').select('*'),
    db.from('resources').select('unit_id, category').eq('status', 'published').not('active_version_id', 'is', null).not('unit_id', 'is', null).limit(1000),
    db.from('tutor_topics').select('unit_id, version').limit(1000),
    db.from('ai_gateway_config').select('settings').eq('singleton', true).maybeSingle(),
  ]);
  if (subjects.error || units.error || chapters.error || files.error || topics.error) throw problem('AI Tutor could not be loaded. Has its database update been run?', 503);
  const byUnit = new Map((chapters.data ?? []).map((row) => [row.unit_id as string, row]));
  const kind: Record<string, string> = { professor: 'P', teacher: 'P', premium_lockdin: 'L', premium: 'L', short_written: 'S', student: 'S' };
  return {
    writer: lunaReady(),
    voice: voiceReady(),
    tutorInr: Number(config.data?.settings?.paidControls?.tutorInr ?? 5),
    subjects: (subjects.data ?? []).map((subject) => ({
      id: subject.id, name: subject.name, semester: subject.semester,
      chapters: (units.data ?? []).filter((unit) => unit.subject_id === subject.id).map((unit) => {
        const row = byUnit.get(unit.id);
        const count = (version: number | null | undefined) => (topics.data ?? []).filter((topic) => topic.unit_id === unit.id && topic.version === version).length;
        return {
          id: unit.id, name: unit.name, number: unit.unit_number,
          files: [...new Set((files.data ?? []).filter((file) => file.unit_id === unit.id).map((file) => kind[file.category]).filter(Boolean))].sort(),
          status: row ? jobState(row) : 'idle',
          step: row?.job_step ?? '', done: row?.job_done ?? 0, total: row?.job_total ?? 0,
          error: row ? (row.job_error || (row.job_status === 'running' && jobState(row) === 'failed' ? 'The server restarted while writing. Press Continue to pick up from there.' : '')) : '',
          live: Boolean(row?.live_version), liveTopics: count(row?.live_version),
          draft: Boolean(row?.draft_version && row.draft_version > (row.live_version ?? 0)),
          cost: Number(row?.cost_inr ?? 0),
        };
      }),
    })),
  };
}

async function chapterRow(db: SupabaseClient, unitId: string) {
  if (!isId(unitId)) throw problem('That chapter was not found.', 404);
  const { data } = await db.from('tutor_chapters').select('*, units(name)').eq('unit_id', unitId).maybeSingle();
  if (!data) throw problem('Nothing has been written for this chapter yet.', 404);
  return data;
}

export async function adminChapter(db: SupabaseClient, unitId: string) {
  const row = await chapterRow(db, unitId);
  const version = Math.max(row.draft_version ?? 0, row.live_version ?? 0);
  const [{ data: topics, error }, { data: config }, { data: price }] = await Promise.all([
    db.from('tutor_topics').select('id, position, title, lesson, edited_at').eq('unit_id', unitId).eq('version', version).order('position'),
    db.from('ai_gateway_config').select('settings').eq('singleton', true).maybeSingle(),
    db.from('ai_gateway_pricing').select('input_rate').eq('model', 'kokoro-82m').order('effective_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (error) throw problem('The chapter could not be loaded. Please try again.', 503);
  const ids = (topics ?? []).map((topic) => topic.id);
  const { data: doubts } = ids.length
    ? await db.from('tutor_doubts').select('id, topic_id, question, answer, used').in('topic_id', ids).eq('shared', true).order('used', { ascending: false }).limit(200)
    : { data: [] };
  const chars = (topics ?? []).reduce((sum, topic) => sum + voiceChars(topic.lesson as Lesson | null), 0);
  return {
    unitId, name: (row.units as { name?: string } | null)?.name ?? '', status: jobState(row), live: row.live_version === version,
    everLive: Boolean(row.live_version), sources: row.sources, writeInr: Number(row.cost_inr ?? 0),
    voiceInr: (chars / 1e6) * Number(price?.input_rate ?? 0.99) * Number(config?.settings?.fx ?? 90),
    topics: topics ?? [], doubts: doubts ?? [],
  };
}

export async function publishChapter(db: SupabaseClient, unitId: string, live: boolean) {
  const row = await chapterRow(db, unitId);
  if (!live) {
    const { error } = await db.from('tutor_chapters').update({ live_version: null, draft_version: Math.max(row.draft_version ?? 0, row.live_version ?? 0), updated_at: new Date().toISOString() }).eq('unit_id', unitId);
    if (error) throw problem('The chapter could not be hidden. Please try again.', 503);
    return;
  }
  if (jobState(row) === 'running') throw problem('Lockie is still writing this chapter. Publish it when it is ready.', 409);
  const version = row.draft_version ?? row.live_version;
  const { data: topics } = await db.from('tutor_topics').select('lesson').eq('unit_id', unitId).eq('version', version);
  if (!topics?.length || topics.some((topic) => !topic.lesson)) throw problem('Some topics are not written yet. Press Continue first.', 409);
  const { error } = await db.from('tutor_chapters').update({
    live_version: version, published_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq('unit_id', unitId);
  if (error) throw problem('The chapter could not be published. Please try again.', 503);
}

export async function editTopic(db: SupabaseClient, unitId: string, topicId: unknown, title: unknown, lesson: unknown) {
  if (!isId(topicId)) throw problem('That topic was not found.', 404);
  const name = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const clean = cleanLesson(lesson) as Lesson | null;
  if (!name) throw problem('Give the topic a name.');
  if (!clean) throw problem('A topic needs at least 3 lines, something on the board, and 1 quiz question with a right answer.');
  const { data, error } = await db.from('tutor_topics')
    .update({ title: name, lesson: clean, edited_at: new Date().toISOString() })
    .eq('id', topicId).eq('unit_id', unitId).select('id');
  if (error || !data?.length) throw problem('The changes could not be saved. Please try again.', 503);
  return clean;
}

/** Draws (or redraws) the picture of one line. */
export async function redrawPicture(db: SupabaseClient, unitId: string, topicId: unknown, beat: unknown) {
  if (!isId(topicId)) throw problem('That topic was not found.', 404);
  const { data } = await db.from('tutor_topics').select('title, lesson').eq('id', topicId).eq('unit_id', unitId).maybeSingle();
  const lesson = data?.lesson as Lesson | undefined;
  const show = lesson?.beats[Number(beat)]?.show;
  if (!lesson || show?.t !== 'picture') throw problem('That line has no picture.', 404);
  const id = await drawPicture(db, unitId, show.prompt);
  if (!id) throw problem('The picture could not be drawn. Please try again.', 502);
  const beats = lesson.beats.map((item, i) => (i === Number(beat) ? { ...item, show: { ...show, id } } : item));
  return editTopic(db, unitId, topicId, data!.title, { ...lesson, beats });
}

