import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readCached, writeCached } from './cache';
import { openCharge, type Payer } from './ledger';
import { speakable } from './lesson.mjs';

/**
 * Lockie's voice: "Puck" from the open Kokoro model, rented per character from DeepInfra.
 * Any server with the same OpenAI-style speech API works too, through TUTOR_VOICE_URL.
 */
const HOST = 'https://api.deepinfra.com';
const MODEL = 'hexgrad/Kokoro-82M';
const voiceName = () => process.env.TUTOR_VOICE?.trim() || 'am_puck';

export const voiceReady = () => Boolean(process.env.DEEPINFRA_API_KEY?.trim() || process.env.TUTOR_VOICE_URL?.trim());

const making = new Map<string, Promise<Buffer | null>>();

const fileName = (words: string) =>
  `v-${createHash('sha256').update(`${MODEL}|${voiceName()}|1|${words}`).digest('hex').slice(0, 40)}.mp3`;

const isMp3 = (data: Buffer) =>
  data.length > 400 && (data.subarray(0, 3).toString('latin1') === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0));

async function readAudio(response: Response): Promise<Buffer | null> {
  let data: Buffer;
  if ((response.headers.get('content-type') || '').includes('json')) {
    const reply = (await response.json()) as { audio?: unknown };
    data = Buffer.from(String(reply.audio ?? '').replace(/^data:[^,]*,/, ''), 'base64');
  } else {
    data = Buffer.from(await response.arrayBuffer());
  }
  return isMp3(data) ? data : null;
}

async function request(words: string): Promise<{ audio: Buffer | null; http: number }> {
  const key = process.env.DEEPINFRA_API_KEY?.trim();
  const custom = process.env.TUTOR_VOICE_URL?.trim();
  const send = (url: string, body: unknown) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
      cache: 'no-store',
    });
  const first = await send(custom || `${HOST}/v1/openai/audio/speech`, {
    model: MODEL, input: words, voice: voiceName(), response_format: 'mp3', speed: 1,
  });
  if (first.ok) {
    const audio = await readAudio(first);
    if (audio || custom) return { audio, http: first.status };
  } else if (custom || ![400, 404, 405, 415, 422].includes(first.status)) {
    return { audio: null, http: first.status };
  }
  // Same voice, DeepInfra's own request format.
  const second = await send(`${HOST}/v1/inference/${MODEL}`, {
    text: words, preset_voice: [voiceName()], output_format: 'mp3', speed: 1,
  });
  return { audio: second.ok ? await readAudio(second) : null, http: second.status };
}

/** The saved voice for a line, or a new one. Null means "no voice right now": captions carry on alone. */
export async function voiceFor(db: SupabaseClient, text: string, payer: Payer): Promise<Buffer | null> {
  const words = speakable(text).slice(0, 600);
  if (!/[\p{L}\p{N}]/u.test(words)) return null;
  const name = fileName(words);
  const saved = await readCached(name);
  if (saved) return saved;
  if (!voiceReady()) return null;

  // Ten students opening the same new line at once still means one paid request.
  const running = making.get(name);
  if (running) return running;
  const job = (async () => {
    const settle = await openCharge(db, payer, {
      task: 'tutor-voice', model: 'kokoro-82m', input: words.length, output: 1,
    });
    if (!settle) return null;
    try {
      const { audio, http } = await request(words);
      await settle(audio ? 'success' : 'failed', { input: audio ? words.length : 0 }, http);
      if (!audio) {
        console.warn('AI Tutor voice failed', { http });
        return null;
      }
      await writeCached(name, audio);
      return audio;
    } catch (error) {
      await settle('timeout', { input: 0 });
      console.warn('AI Tutor voice failed', { name: error instanceof Error ? error.name : 'unknown' });
      return null;
    }
  })().finally(() => making.delete(name));
  making.set(name, job);
  return job;
}
