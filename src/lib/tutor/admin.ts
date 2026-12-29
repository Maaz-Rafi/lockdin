import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { lunaReady } from './ai';
import { drawPicture, REWRITING } from './generate';
import { cleanLesson, lessonLines } from './lesson.mjs';
import { cloneOf } from './clone';
import { cloneOn } from './clone-state';
import { MAX_TOPICS, type Point } from './generate-helpers.mjs';
import { allRows, isId } from './server';
import type { Lesson } from './types';
import { claimRecording, type Recording } from './record';
import { spoken, voiceNote, voiceReady, type Voice } from './voice';

const STALE_MS = 4 * 60 * 1000;
const problem = (message: string, status = 400) => new LearningError(status, message);

/** A run whose server restarted never says it failed, so a silent one is shown as stopped. */
const jobState = (row: { job_status: string; job_beat_at: string | null; job_step?: string | null }) =>
  row.job_status === 'running' && Date.now() - Date.parse(row.job_beat_at ?? '') > STALE_MS
    // A topic being rewritten still has its old lesson, so there is nothing to continue.
    ? (row.job_step?.startsWith(REWRITING) ? 'ready' : 'failed')
    : row.job_status;

const voiceChars = (lesson: Lesson | null) => (lesson ? lessonLines(lesson).reduce((sum, line) => sum + spoken(line).length, 0) : 0);

const VOICE_STALE_MS = 2 * 60 * 1000;
type VoiceRow = { voice_job: string | null; voice_beat_at: string | null; voice_note: string | null; voice_done: number; voice_total: number };
const recordingState = (row: VoiceRow) => {
  const active = Boolean(row.voice_job) && Date.now() - Date.parse(row.voice_beat_at ?? '') < VOICE_STALE_MS;
  return {
    recording: active ? { done: row.voice_done, total: row.voice_total } : null,
    voiceNote: active ? '' : row.voice_job ? 'The server restarted while recording. Press Publish again; finished lines are kept.' : (row.voice_note ?? ''),
  };
};

export type VoiceUsage = {
  chapterChars: number; doubtChars: number; limit: number; doubtLimit: number; resetAt: string;
  puckInr: number;
};
async function voiceState(db: SupabaseClient) {
  const { data, error } = await db.rpc('tutor_voice_usage');
  const state = (voice: Voice) => ({ ready: voiceReady(voice), note: voiceNote(voice) });
  return { google: state('google'), puck: state('puck'), own: cloneOn(), usage: error ? null : (data as VoiceUsage) };
}

export async function adminOverview(db: SupabaseClient) {
  const [subjects, units, chapters, files, explained, topics, config, voices] = await Promise.all([
    db.from('subjects').select('id, name, semester').neq('status', 'archived').order('semester').order('sort_order'),
    db.from('units').select('id, name, unit_number, subject_id').neq('status', 'archived').order('sort_order').order('unit_number'),
    db.from('tutor_chapters').select('*'),
    allRows<{ id: string; unit_id: string; category: string; active_version_id: string }>((from, to) =>
      db.from('resources').select('id, unit_id, category, active_version_id').eq('status', 'published').not('active_version_id', 'is', null).not('unit_id', 'is', null).order('id').range(from, to)),
    allRows<{ resource_id: string; resource_version_id: string }>((from, to) =>
      db.from('guide_document_explanations').select('resource_id, resource_version_id').eq('is_shared', true).in('status', ['approved', 'draft']).order('id').range(from, to)),
    allRows<{ unit_id: string; version: number; voice: Voice | null; first: string | null }>((from, to) =>
      db.from('tutor_topics').select('unit_id, version, voice, first:brief->points->0->>text').order('id').range(from, to)),
    db.from('ai_gateway_config').select('settings').eq('singleton', true).maybeSingle(),
    voiceState(db),
  ]);
  if (!voices.usage) throw problem('Run the newest AI Tutor database update (two voices) first.', 503);
  if (subjects.error || units.error || chapters.error || files.error || topics.error) throw problem('AI Tutor could not be loaded. Has its database update been run?', 503);
  const byUnit = new Map((chapters.data ?? []).map((row) => [row.unit_id as string, row]));
  // Explanations are an extra, so the page still opens when they cannot be read.
  const versions = new Set(explained.data.map((row) => row.resource_version_id));
  const kind: Record<string, string> = { professor: 'P', teacher: 'P', premium_lockdin: 'L', premium: 'L', short_written: 'S', student: 'S' };
  return {
    writer: lunaReady(),
    voices,
    tutorInr: Number(config.data?.settings?.paidControls?.tutorInr ?? 5),
    subjects: (subjects.data ?? []).map((subject) => ({
      id: subject.id, name: subject.name, semester: subject.semester,
      chapters: (units.data ?? []).filter((unit) => unit.subject_id === subject.id).map((unit) => {
        const row = byUnit.get(unit.id);
        const count = (version: number | null | undefined) => topics.data.filter((topic) => topic.unit_id === unit.id && topic.version === version).length;
        const newest = Math.max(row?.draft_version ?? 0, row?.live_version ?? 0);
        return {
          id: unit.id, name: unit.name, number: unit.unit_number,
          files: ['P', 'E', 'L', 'S'].filter((letter) => files.data.some((file) =>
            file.unit_id === unit.id && kind[file.category] && (letter === 'E' ? versions.has(file.active_version_id) : kind[file.category] === letter))),
          // Written before lessons had a checklist: shorter, with 3-option questions and no written answer.
          old: topics.data.some((topic) => topic.unit_id === unit.id && topic.version === newest && !topic.first),
          // Written before a chapter was limited to a few topics.
          tooMany: count(newest) > MAX_TOPICS ? count(newest) : 0,
          status: row ? jobState(row) : 'idle',
          step: row?.job_step ?? '', done: row?.job_done ?? 0, total: row?.job_total ?? 0,
          error: row ? (row.job_error || (row.job_status === 'running' && jobState(row) === 'failed' ? 'The server restarted while writing. Press Continue to pick up from there.' : '')) : '',
          live: Boolean(row?.live_version), liveTopics: count(row?.live_version),
          draft: Boolean(row?.draft_version && row.draft_version > (row.live_version ?? 0)),
          cost: Number(row?.cost_inr ?? 0),
          voice: topics.data.find((topic) => topic.unit_id === unit.id && topic.version === row?.live_version)?.voice ?? null,
          ...(row ? recordingState(row) : { recording: null, voiceNote: '' }),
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
    db.from('tutor_topics').select('id, position, title, brief, lesson, voice, edited_at').eq('unit_id', unitId).eq('version', version).order('position'),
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
    unitId, name: (row.units as { name?: string } | null)?.name ?? '', status: jobState(row), step: row.job_step ?? '', error: row.job_error ?? '', live: row.live_version === version,
    everLive: Boolean(row.live_version), sources: row.sources, writeInr: Number(row.cost_inr ?? 0),
    voiceChars: chars, ...recordingState(row),
    voiceInr: (chars / 1e6) * Number(price?.input_rate ?? 0.99) * Number(config?.settings?.fx ?? 90),
    topics: (topics ?? []).map(({ brief, ...topic }) => ({
      ...topic,
      own: cloneOf(topic.lesson as Lesson | null),
      points: ((brief as { points?: Point[] } | null)?.points ?? []).map((point) => ({
        text: point.text, parts: point.parts ?? [], taught: point.taught ?? null, syllabus: point.syllabus === true, web: Boolean(point.gaps) || !point.from.length,
      })),
    })),
    doubts: doubts ?? [],
  };
}

/**
 * Publishing records the voice first and goes live on its own when that is done. Returns the recording
 * for the caller to run in the background, or null when the chapter is already live or hidden.
 */
export async function publishChapter(db: SupabaseClient, unitId: string, action: 'publish' | 'hide' | 'record'): Promise<Recording | null> {
  const row = await chapterRow(db, unitId);
  if (action !== 'hide' && jobState(row) === 'running') throw problem('Lockie is still writing in this chapter. Wait until it is done.', 409);
  if (recordingState(row).recording) throw problem('Lockie is recording this chapter right now. Give it a few minutes.', 409);
  if (action === 'hide') {
    const { error } = await db.from('tutor_chapters').update({ live_version: null, draft_version: Math.max(row.draft_version ?? 0, row.live_version ?? 0), updated_at: new Date().toISOString() }).eq('unit_id', unitId);
    if (error) throw problem('The chapter could not be hidden. Please try again.', 503);
    return null;
  }
  if (action === 'record' && !row.live_version) throw problem('Publish this chapter first.', 409);
  const version = action === 'record' ? row.live_version : (row.draft_version ?? row.live_version);
  const { data: topics } = await db.from('tutor_topics').select('lesson').eq('unit_id', unitId).eq('version', version);
  if (!topics?.length || topics.some((topic) => !topic.lesson)) throw problem('Some topics are not written yet. Press Continue first.', 409);
  if (voiceReady()) {
    const recording = await claimRecording(db, unitId, version);
    if (!recording) throw problem('The recording could not start. Please try again.', 409);
    return recording;
  }
  if (action === 'record') throw problem('Lockie has no voice key yet, so there is nothing to record with.', 409);
  const { error } = await db.from('tutor_chapters').update({
    voice_note: 'Captions only, because no voice key was set when it was published.',
    live_version: version, published_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq('unit_id', unitId);
  if (error) throw problem('The chapter could not be published. Please try again.', 503);
  return null;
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

