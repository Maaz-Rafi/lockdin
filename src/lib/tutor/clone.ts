import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { cloneMemory, inVoice, type CloneState } from './clone-state';
import { FIXED_LINES, lessonLines } from './lesson.mjs';
import type { Lesson } from './types';
import { spoken } from './voice';

/**
 * Lockie's own voice, copied from a recording Admin made. The site's server is too small to make it, so the
 * Admin page does that in the browser and sends finished lines here. This side only keeps and plays files:
 *  - voice.json     which recording is in use, and whether students hear it
 *  - recording.wav  the recording itself, for Admin only
 *  - lines/         finished lines
 *  - model/         the voice model, fetched once by deploy/oracle/voice-model.sh
 * Unlike .tutor-cache these are not made again by themselves, so the folder must not be deleted.
 */
const LINE = /^[0-9a-f]{40}$/;

async function put(name: string, data: Buffer | string) {
  const temp = inVoice(`${name}.${randomUUID()}.tmp`);
  try {
    await mkdir(path.dirname(inVoice(name)), { recursive: true, mode: 0o700 });
    await writeFile(temp, data, { mode: 0o600 });
    await rename(temp, inVoice(name));
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    console.warn('Lockie voice file could not be saved', { code: (error as NodeJS.ErrnoException)?.code });
    throw new LearningError(507, 'The server could not save the sound. Its disk may be full.');
  }
}

/** The file name carries the recording and the words, so a new recording or a changed line is a new file. */
const keyOf = (id: string, words: string) => createHash('sha256').update(`${id}|1|${words}`).digest('hex').slice(0, 40);
const wordsOf = (lessons: Lesson[]) => [...new Set([...Object.values(FIXED_LINES), ...lessons.flatMap((lesson) => lessonLines(lesson))].map(spoken))].filter(Boolean);

/** Set when students hear this topic in the cloned voice: only once every line of it is there, so voices never mix. */
export function cloneOf(lesson: Lesson | null | undefined): string | null {
  const { state, lines } = cloneMemory();
  if (!state?.on || !lesson) return null;
  return wordsOf([lesson]).every((words) => lines.has(keyOf(state.id, words))) ? `own-${state.id}` : null;
}
export async function cloneLine(lesson: Lesson, line: string): Promise<Buffer | null> {
  const { state } = cloneMemory();
  return state && cloneOf(lesson) ? readFile(inVoice('lines', `${keyOf(state.id, spoken(line))}.mp3`)).catch(() => null) : null;
}

const MODEL = {
  encoder: 'encoder.onnx', reader: 'text_conditioner.onnx', main: 'lm_main.int8.onnx', flow: 'lm_flow.int8.onnx', decoder: 'decoder.int8.onnx',
  vocab: 'vocab.json', scores: 'token_scores.json',
} as const;
const size = (name: string) => {
  try {
    return statSync(inVoice(name)).size;
  } catch {
    return 0;
  }
};
const modelReady = () => Object.values(MODEL).every((file) => size(path.join('model', file)) > 0);

/** A model file or the recording, for the Admin page only. */
export function cloneFile(name: string): Response {
  const file = name === 'recording' ? 'recording.wav' : Object.hasOwn(MODEL, name) ? path.join('model', MODEL[name as keyof typeof MODEL]) : '';
  const length = file ? size(file) : 0;
  if (!length) throw new LearningError(404, name === 'recording' ? 'There is no recording yet.' : 'The voice model is not on the server yet.');
  return new Response(Readable.toWeb(createReadStream(inVoice(file))) as ReadableStream, {
    headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(length),
      // Compression on the way drops or changes Content-Length, and the browser has to know when a file is whole.
      'X-File-Size': String(length), 'Cache-Control': 'private, no-store, no-transform', 'X-Content-Type-Options': 'nosniff' },
  });
}

async function liveLessons(db: SupabaseClient, unitId?: string) {
  let query = db.from('tutor_chapters').select('unit_id, live_version, units(name, unit_number, subjects(name))').not('live_version', 'is', null);
  if (unitId) query = query.eq('unit_id', unitId);
  const { data: chapters, error } = await query;
  if (error) throw new LearningError(503, 'The chapters could not be loaded. Please try again.');
  return Promise.all((chapters ?? []).map(async (chapter) => {
    const { data, error: failed } = await db.from('tutor_topics').select('lesson').eq('unit_id', chapter.unit_id).eq('version', chapter.live_version).order('position');
    if (failed) throw new LearningError(503, 'The chapters could not be loaded. Please try again.');
    const unit = chapter.units as unknown as { name?: string; unit_number?: number; subjects?: { name?: string } } | null;
    const words = wordsOf((data ?? []).map((topic) => topic.lesson as Lesson | null).filter((lesson) => lesson !== null));
    return { id: chapter.unit_id as string, name: unit?.name ?? '', number: Number(unit?.unit_number ?? 0), subject: unit?.subjects?.name ?? '', words };
  }));
}

export async function cloneOverview(db: SupabaseClient) {
  const { state, lines } = cloneMemory();
  const chapters = await liveLessons(db);
  return {
    model: modelReady(), voice: state,
    chapters: chapters.map(({ words, ...chapter }) => ({
      ...chapter, total: words.length, letters: words.reduce((sum, line) => sum + line.length, 0),
      have: state ? words.filter((line) => lines.has(keyOf(state.id, line))).length : 0,
    })).sort((a, b) => a.subject.localeCompare(b.subject) || a.number - b.number),
  };
}

/** The lines of one live chapter that are not there yet. */
export async function missingLines(db: SupabaseClient, unitId: string) {
  const { state, lines } = cloneMemory();
  if (!state) throw new LearningError(409, 'Save your voice first.');
  const [chapter] = await liveLessons(db, unitId);
  if (!chapter) throw new LearningError(409, 'Publish this chapter first.');
  return { voice: state.id, lines: chapter.words.map((words) => ({ key: keyOf(state.id, words), words })).filter((line) => !lines.has(line.key)) };
}

export async function saveRecording(data: Buffer): Promise<CloneState> {
  // 24 kHz, mono, 16 bit: 8 to 23 seconds. Anything else did not come from the Admin page.
  const format = data.length > 44 && data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WAVE' && data.readUInt16LE(22) === 1 && data.readUInt32LE(24) === 24000;
  if (!format || data.length < 44 + 8 * 48000 || data.length > 44 + 23 * 48000) throw new LearningError(400, 'That recording could not be used. Please record it again.');
  const now = cloneMemory();
  const state = { id: randomUUID().slice(0, 8), on: true, savedAt: new Date().toISOString() };
  await put('recording.wav', data);
  await put('voice.json', JSON.stringify(state));
  now.state = state;
  // Lines of the recording before this one can never be played again.
  now.lines.clear();
  await rm(inVoice('lines'), { recursive: true, force: true }).catch(() => {});
  return state;
}

export async function saveLine(voice: string, key: string, data: Buffer) {
  const now = cloneMemory();
  if (!now.state || now.state.id !== voice) throw new LearningError(409, 'The voice was changed meanwhile. Start again.');
  const mp3 = data.length > 400 && data[0] === 0xff && (data[1] & 0xe0) === 0xe0;
  if (!LINE.test(key) || !mp3) throw new LearningError(400, 'That sound could not be used.');
  await put(`lines/${key}.mp3`, data);
  now.lines.add(key);
}

export async function switchClone(on: boolean) {
  const now = cloneMemory();
  if (!now.state) throw new LearningError(409, 'Save your voice first.');
  const state = { ...now.state, on };
  await put('voice.json', JSON.stringify(state));
  now.state = state;
}

/** Removes the recording and everything that was made with it. The model stays. */
export async function forgetClone() {
  const now = cloneMemory();
  try {
    await Promise.all(['voice.json', 'recording.wav', 'lines'].map((name) => rm(inVoice(name), { recursive: true, force: true })));
  } catch {
    throw new LearningError(503, 'The voice could not be deleted. Please try again.');
  }
  now.state = null;
  now.lines.clear();
}
