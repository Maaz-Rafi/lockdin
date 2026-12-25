import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { FIXED_LINES } from './lesson.mjs';
import type { Lesson } from './types';
import { bookGoogle, makeLine, readyVoices, savedVoice, spoken, voiceFor, type Voice } from './voice';

/**
 * Records a whole chapter before students see it, so nobody waits for a voice, not even the first
 * student. A chapter gets ONE voice: Google when all of it fits in this month's free characters,
 * otherwise DeepInfra. It goes live by itself when the recording is done.
 */
export type Recording = { db: SupabaseClient; unitId: string; jobId: string; version: number };

const PAYER = { shared: 'tutor:voice' };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const lessonLines = (lesson: Lesson) => [
  ...lesson.beats.map((beat) => beat.say),
  ...lesson.quiz.flatMap((item) => [item.q, item.right, item.wrong.say]),
];

export async function claimRecording(db: SupabaseClient, unitId: string, version: number): Promise<Recording | null> {
  const jobId = randomUUID();
  const { data, error } = await db.rpc('tutor_claim_voice', { p_unit: unitId, p_job: jobId });
  return !error && data === true ? { db, unitId, jobId, version } : null;
}

type Result = { made: number; missing: string[]; note: string };

/** Three lines at a time stays well inside both companies' limits. */
async function recordLines(db: SupabaseClient, lines: string[], voice: Voice, onLine: () => void): Promise<Result> {
  const queue = [...lines];
  const missing: string[] = [];
  let note = '';
  let stop = false;
  const worker = async () => {
    for (let words = queue.shift(); words !== undefined; words = queue.shift()) {
      let done = false;
      for (let attempt = 0; attempt < 3 && !done && !stop; attempt++) {
        if (attempt) await sleep(attempt * 4000);
        const made = await makeLine(db, words, voice, { payer: PAYER, use: 'chapter', booked: voice === 'google', timeoutMs: 20000 });
        done = Boolean(made.audio && made.saved);
        if (done) break;
        note = made.audio ? 'The server could not save the sound. Its disk may be full.' : (made.note ?? note);
        if (made.stop || made.audio) stop = true;
        else if (made.http === 429) await sleep(12000);
      }
      if (done) onLine();
      else missing.push(words);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { made: lines.length - missing.length, missing, note };
}

export async function runRecording(job: Recording) {
  const { db, unitId, jobId, version } = job;
  let done = 0;
  let total = 0;
  const report = () =>
    db.from('tutor_chapters').update({ voice_done: done, voice_total: total, voice_beat_at: new Date().toISOString() })
      .eq('unit_id', unitId).eq('voice_job', jobId).then(() => undefined, () => undefined);
  const beat = setInterval(() => void report(), 3000);
  const finish = (values: Record<string, unknown>) =>
    db.from('tutor_chapters').update({ voice_job: null, voice_beat_at: null, updated_at: new Date().toISOString(), ...values })
      .eq('unit_id', unitId).eq('voice_job', jobId).select('unit_id');
  try {
    const { data: topics, error } = await db.from('tutor_topics').select('id, lesson').eq('unit_id', unitId).eq('version', version);
    if (error || !topics?.length || topics.some((topic) => !topic.lesson)) throw new Error('NO_LESSON');
    const lines = [...new Set([...topics.flatMap((topic) => lessonLines(topic.lesson as Lesson)), ...Object.values(FIXED_LINES)].map(spoken))].filter(Boolean);
    total = lines.length;

    let best: { voice: Voice; missing: number } | null = null;
    let note = '';
    for (const voice of readyVoices()) {
      const have = await Promise.all(lines.map(async (words) => Boolean(await savedVoice(words, voice, 'chapter'))));
      const needed = lines.filter((_, i) => !have[i]);
      const chars = needed.reduce((sum, words) => sum + words.length, 0);
      done = lines.length - needed.length;
      await report();
      if (voice === 'google' && !(await bookGoogle(db, 'chapter', chars))) {
        note = 'This chapter did not fit in this month’s free Google characters.';
        continue;
      }
      const result = await recordLines(db, needed, voice, () => { done++; });
      // Characters Google never spoke go back to the month.
      if (voice === 'google' && result.missing.length) await bookGoogle(db, 'chapter', -result.missing.reduce((sum, words) => sum + words.length, 0));
      if (!best || result.missing.length < best.missing) best = { voice, missing: result.missing.length };
      if (!result.missing.length) break;
      note = result.note;
    }
    const voice = best?.voice ?? null;
    if (voice) {
      const saved = await db.from('tutor_topics').update({ voice }).eq('unit_id', unitId).eq('version', version);
      if (saved.error) throw new Error('SAVE');
    }
    // A missing voice never holds a lesson back: those lines run on captions and are tried again when played.
    const { data: finished, error: failed } = await finish({
      live_version: version, published_at: new Date().toISOString(),
      voice_note: (best && !best.missing ? '' : `${best ? `${best.missing} of ${total} lines have` : 'This chapter has'} captions only. ${note}`).trim().slice(0, 300),
    });
    if (failed || !finished?.length) throw new Error('SAVE');
  } catch (error) {
    console.error('AI Tutor recording stopped', { unitId, reason: error instanceof Error ? error.message : 'unknown' });
    await finish({ voice_note: 'The recording stopped before it finished. Press Publish again; finished lines are kept.' });
  } finally {
    clearInterval(beat);
  }
}

/** After an edit to a recorded topic: records only the lines that changed, in the same voice. */
export async function recordEdits(db: SupabaseClient, topicId: string) {
  const { data } = await db.from('tutor_topics').select('lesson, voice').eq('id', topicId).maybeSingle();
  if (!data?.voice || !data.lesson) return;
  for (const line of lessonLines(data.lesson as Lesson)) {
    const words = spoken(line);
    if (words && !(await savedVoice(words, data.voice, 'chapter')))
      await voiceFor(db, line, { payer: PAYER, use: 'chapter', voice: data.voice });
  }
}
