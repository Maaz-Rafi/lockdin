import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCached, writeCached } from './cache';
import { cloneOn } from './clone-state';
import { googleRefusal, keyProblem, readKey } from './google-key.mjs';
import { googleKey, keepGoogleKey } from './google-key-store';
import { openCharge, type Payer } from './ledger';
import { speakable } from './lesson.mjs';

/**
 * Lockie has two voices:
 *  - google: Google Cloud, Indian English. Free up to a monthly number of characters, which the
 *    database counts BEFORE anything is sent, so the free amount is never passed.
 *  - puck: the open Kokoro model on DeepInfra, paid per character from prepaid credit.
 * If neither can speak, the board carries on with captions.
 * A voice cloned by Admin (clone.ts) goes before both. While it is on, the paid one is never used for new lines.
 */
export type Voice = 'google' | 'puck';
/** Chapters and doubts have separate shares of Google's free characters, and doubt files are cleaned up. */
export type Use = 'chapter' | 'doubt';

const env = (name: string) => process.env[name]?.trim() || '';
const DEEPINFRA = 'https://api.deepinfra.com';
const KOKORO = 'hexgrad/Kokoro-82M';
const names: Record<Voice, () => string> = {
  google: () => env('TUTOR_GOOGLE_VOICE') || 'en-IN-Chirp3-HD-Puck',
  puck: () => env('TUTOR_VOICE') || 'am_puck',
};
const configured: Record<Voice, () => boolean> = {
  google: () => Boolean(googleKey()),
  puck: () => Boolean(env('DEEPINFRA_API_KEY') || env('TUTOR_VOICE_URL')),
};
export const voiceReady = (voice?: Voice) => (voice ? configured[voice]() : configured.google() || configured.puck());
/** With a cloned voice, Google's free characters are the only helper: nobody expects a DeepInfra bill then. */
const usable = (voice: Voice) => configured[voice]() && !(voice === 'puck' && cloneOn() && !env('TUTOR_VOICE_URL'));
export const readyVoices = () => (['google', 'puck'] as const).filter(usable);
export const otherVoice = (voice: Voice): Voice => (voice === 'google' ? 'puck' : 'google');

/** A voice that just refused rests for a moment, so students do not wait for it on every line. */
type Trouble = { until: number; note: string };
const shared = globalThis as typeof globalThis & { lockieVoiceTrouble?: Partial<Record<Voice, Trouble>>; lockieGoogleWorked?: boolean };
const trouble = (shared.lockieVoiceTrouble ??= {});
const resting = (voice: Voice) => (trouble[voice]?.until ?? 0) > Date.now();
/** What is wrong right now. A key that cannot work is reported before anyone presses Test. */
export const voiceNote = (voice: Voice) => trouble[voice]?.note || (voice === 'google' && !shared.lockieGoogleWorked ? keyProblem(googleKey()) : '');

export const spoken = (text: string) => {
  const words = speakable(text).slice(0, 600);
  return /[\p{L}\p{N}]/u.test(words) ? words : '';
};
const fileName = (words: string, voice: Voice, use: Use) =>
  `${use === 'doubt' ? 'd' : 'v'}-${createHash('sha256').update(`${voice}|${names[voice]()}|1|${words}`).digest('hex').slice(0, 40)}.mp3`;
export const savedVoice = (words: string, voice: Voice, use: Use) => readCached(fileName(words, voice, use));

const isMp3 = (data: Buffer) =>
  data.length > 400 && (data.subarray(0, 3).toString('latin1') === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0));

/** `stop` means trying again now is pointless: a wrong key, no credit, billing switched off. */
type Reply = { audio: Buffer | null; http: number | null; stop?: boolean; note?: string };

const post = (url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) =>
  fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs), cache: 'no-store',
  });

async function readAudio(response: Response): Promise<Buffer | null> {
  let data: Buffer;
  if ((response.headers.get('content-type') || '').includes('json')) {
    const reply = (await response.json()) as { audio?: unknown; audioContent?: unknown };
    data = Buffer.from(String(reply.audioContent ?? reply.audio ?? '').replace(/^data:[^,]*,/, ''), 'base64');
  } else {
    data = Buffer.from(await response.arrayBuffer());
  }
  return isMp3(data) ? data : null;
}

async function puckRefusal(response: Response): Promise<Reply> {
  const text = (await response.text().catch(() => '')).slice(0, 2000);
  const http = response.status;
  const note =
    http === 402 || /balance/i.test(text) ? 'DeepInfra has no credit left.'
      : http === 401 || /invalid.*key|key.*invalid/i.test(text) ? 'DeepInfra did not accept the key.'
        : http === 403 ? 'DeepInfra refused the request. Check what the key is allowed to do.'
          : http === 429 ? 'DeepInfra is busy. Too many lines at once.'
            : `DeepInfra answered with error ${http}.`;
  return { audio: null, http, note, stop: [401, 402, 403].includes(http) };
}

async function askGoogle(words: string, timeoutMs: number, key = googleKey()): Promise<Reply> {
  // A header can only carry plain characters, and no real key has any others.
  if (/[^\u0021-\u007e]/.test(key)) return { audio: null, http: 400, note: keyProblem(key), stop: true };
  const name = names.google();
  const response = await post(
    env('GOOGLE_TTS_URL') || 'https://texttospeech.googleapis.com/v1/text:synthesize',
    { 'X-Goog-Api-Key': key },
    { input: { text: words }, voice: { languageCode: name.split('-').slice(0, 2).join('-'), name }, audioConfig: { audioEncoding: 'MP3' } },
    timeoutMs,
  );
  if (!response.ok)
    return { audio: null, http: response.status, ...googleRefusal(response.status, (await response.text().catch(() => '')).slice(0, 4000), key) };
  const audio = await readAudio(response);
  return { audio, http: response.status, ...(audio ? {} : { note: 'Google sent no sound back.' }) };
}

async function askPuck(words: string, timeoutMs: number): Promise<Reply> {
  const custom = env('TUTOR_VOICE_URL');
  const headers: Record<string, string> = env('DEEPINFRA_API_KEY') ? { Authorization: `Bearer ${env('DEEPINFRA_API_KEY')}` } : {};
  const first = await post(custom || `${DEEPINFRA}/v1/openai/audio/speech`, headers, {
    model: KOKORO, input: words, voice: names.puck(), response_format: 'mp3', speed: 1,
  }, timeoutMs);
  if (first.ok) {
    const audio = await readAudio(first);
    if (audio || custom) return { audio, http: first.status };
  } else if (custom || ![400, 404, 405, 415, 422].includes(first.status)) {
    return puckRefusal(first);
  }
  // Same voice, DeepInfra's own request format.
  const second = await post(`${DEEPINFRA}/v1/inference/${KOKORO}`, headers, {
    text: words, preset_voice: [names.puck()], output_format: 'mp3', speed: 1,
  }, timeoutMs);
  if (!second.ok) return puckRefusal(second);
  const audio = await readAudio(second);
  return { audio, http: second.status, ...(audio ? {} : { note: 'DeepInfra sent no sound back.' }) };
}

export async function bookGoogle(db: SupabaseClient, use: Use, chars: number): Promise<boolean> {
  if (!chars) return true;
  const { data, error } = await db.rpc('tutor_google_book', { p_use: use, p_chars: chars });
  if (error) console.warn('AI Tutor voice counter unavailable', { code: error.code });
  // No counter, no Google: an uncounted line could end up on a bill.
  return !error && data === true;
}

type Made = { audio: Buffer | null; stop?: boolean; note?: string; saved?: boolean; http?: number | null };
type Options = { payer: Payer; use: Use; /** The caller already counted these characters. */ booked?: boolean; timeoutMs?: number };
const making = new Map<string, Promise<Made>>();

/** Makes one line in one voice and saves it. Ten students at the same new line still means one request. */
export function makeLine(db: SupabaseClient, words: string, voice: Voice, options: Options): Promise<Made> {
  const name = fileName(words, voice, options.use);
  const running = making.get(name);
  if (running) return running;
  const job = (async (): Promise<Made> => {
    if (!configured[voice]()) return { audio: null, stop: true };
    const chars = words.length;
    const timeoutMs = options.timeoutMs ?? 12000;
    let reply: Reply;
    if (voice === 'google') {
      if (!options.booked && !(await bookGoogle(db, options.use, chars))) return { audio: null, stop: true, note: 'This month’s free Google characters are used up.' };
      // A line that timed out may still have been counted by Google, so only clear refusals are given back.
      reply = await askGoogle(words, timeoutMs).catch(() => ({ audio: null, http: null, note: 'Google did not answer in time.' }));
      if (!reply.audio && reply.http !== null && reply.http !== 200 && !options.booked) await bookGoogle(db, options.use, -chars);
    } else {
      const settle = await openCharge(db, options.payer, { task: 'tutor-voice', model: 'kokoro-82m', input: chars, output: 1 });
      if (!settle) return { audio: null, note: 'The AI cost counter is busy.' };
      reply = await askPuck(words, timeoutMs).catch(() => ({ audio: null, http: null, note: 'DeepInfra did not answer in time.' }));
      await settle(reply.audio ? 'success' : reply.http === null ? 'timeout' : 'failed', { input: reply.audio ? chars : 0 }, reply.http);
    }
    if (!reply.audio) {
      trouble[voice] = { until: Date.now() + (reply.stop ? 60000 : 15000), note: reply.note ?? '' };
      console.warn('AI Tutor voice failed', { voice, http: reply.http });
      return { audio: null, stop: reply.stop, note: reply.note, http: reply.http };
    }
    delete trouble[voice];
    if (voice === 'google') shared.lockieGoogleWorked = true;
    return { audio: reply.audio, saved: await writeCached(name, reply.audio) };
  })().finally(() => making.delete(name));
  making.set(name, job);
  return job;
}

/**
 * The voice for one line a listener is waiting for: the saved one, else a new one in the wanted voice,
 * else the other voice. Null means "no voice right now" and the captions carry on alone.
 */
export async function voiceFor(
  db: SupabaseClient, text: string, options: { payer: Payer; use: Use; voice?: Voice | null },
): Promise<Buffer | null> {
  const words = spoken(text);
  if (!words) return null;
  const first = options.voice ?? (configured.google() ? 'google' : 'puck');
  const order = [first, otherVoice(first)];
  for (const voice of order) {
    const saved = await savedVoice(words, voice, options.use);
    if (saved) return saved;
  }
  for (const voice of order) {
    if (!usable(voice) || resting(voice)) continue;
    const { audio } = await makeLine(db, words, voice, options);
    if (audio) return audio;
  }
  return null;
}

/** One voice for a whole new doubt: the chapter's own voice while Google has room, else DeepInfra. */
export async function doubtVoice(db: SupabaseClient, chapter: Voice | null, lines: string[]): Promise<Voice | null> {
  if (chapter === 'puck' && usable('puck')) return 'puck';
  if (configured.google() && !resting('google')) {
    const { data, error } = await db.rpc('tutor_google_doubt_room');
    if (!error && Number(data) >= lines.reduce((sum, line) => sum + spoken(line).length, 0)) return 'google';
  }
  return usable('puck') ? 'puck' : configured.google() ? 'google' : null;
}

const TEST_LINE = 'Hey, Lockie here. If you can hear this, my voice works. Now go publish something.';
type Tested = { ok: boolean; note: string; audio?: string };

/** Tries a key Admin pasted with Google itself, and keeps it only when Lockie really spoke with it. */
export async function saveGoogleKey(db: SupabaseClient, raw: string): Promise<Tested> {
  const key = readKey(raw);
  if (!key) return { ok: false, note: 'Paste the key first.' };
  if (!(await bookGoogle(db, 'chapter', TEST_LINE.length))) return { ok: false, note: 'This month’s free Google characters are used up, so no key can be tested now.' };
  const reply = await askGoogle(TEST_LINE, 15000, key).catch(() => ({ audio: null, http: null, note: 'Google did not answer in time. Please try again.' }));
  if (!reply.audio) {
    if (reply.http !== null && reply.http !== 200) await bookGoogle(db, 'chapter', -TEST_LINE.length);
    return { ok: false, note: reply.note ?? 'Google sent no sound back.' };
  }
  const kept = await keepGoogleKey(key);
  delete trouble.google;
  shared.lockieGoogleWorked = true;
  return {
    ok: true, audio: `data:audio/mpeg;base64,${reply.audio.toString('base64')}`,
    note: kept ? 'It works, and the key is saved.' : 'It works, but the server could not save the key, so it is lost at the next restart.',
  };
}

/** Admin's "Test this voice" button. */
export async function testVoice(db: SupabaseClient, voice: Voice): Promise<Tested> {
  if (!configured[voice]()) return { ok: false, note: `${voice === 'google' ? 'GOOGLE_TTS_API_KEY' : 'DEEPINFRA_API_KEY'} is not in the server settings file yet.` };
  // Always a real request: a saved sound would say nothing about today's key or credit.
  const made = await makeLine(db, TEST_LINE, voice, { payer: { shared: 'tutor:voice' }, use: 'chapter', timeoutMs: 15000 });
  return made.audio
    ? { ok: true, note: 'It works.', audio: `data:audio/mpeg;base64,${made.audio.toString('base64')}` }
    : { ok: false, note: made.note || 'It did not answer. Please try again.' };
}
