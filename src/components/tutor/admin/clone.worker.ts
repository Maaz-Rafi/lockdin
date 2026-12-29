import { Mp3Encoder } from '@breezystack/lamejs';
import * as ort from 'onnxruntime-web/wasm';
import { createVoice, hearVoice, RATE } from '@/lib/tutor/pocket.mjs';
import { tidyLine, toInt16 } from '@/lib/tutor/recording.mjs';
import { sayNumbers } from '@/lib/tutor/say-numbers.mjs';

/** Makes Lockie's cloned voice on this computer, away from the page so the page never freezes. */
export type Ask = { id: number } & ({ do: 'hear'; recording: Float32Array } | { do: 'learn'; heard: Heard } | { do: 'say'; text: string });
export type Heard = { data: Float32Array; dims: number[] };
export type Done = { id: number; heard?: Heard; mp3?: ArrayBuffer };
export type Answer = { loaded: number } | { id: number; error: string } | Done;

const page = self as unknown as { postMessage(message: Answer, move?: Transferable[]): void; onmessage: ((event: MessageEvent<Ask>) => void) | null };
const CACHE = 'lockie-voice-model-1';
/** About how big everything is together, only for the progress bar. */
const TOTAL = 198.3e6;
const HEARING = 72.7e6;

ort.env.wasm.numThreads = 1;

let voice: Awaited<ReturnType<typeof createVoice>> | null = null;

let loaded = 0;

/** One file of the model. The browser keeps it, so the 200 MB come from the site's server only once. */
async function load(name: string): Promise<unknown> {
  const url = `/api/admin/tutor/voice?file=${name}`;
  const kept = await caches.open(CACHE).catch(() => null);
  const old = await kept?.match(url);
  const response = old ?? await fetch(url).catch(() => { throw new Error('The connection dropped. Please try again.'); });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || 'The voice model could not be loaded.');
  const size = Number(response.headers.get('x-file-size'));
  const data = new Uint8Array(size);
  let at = 0;
  const reader = response.body!.getReader();
  for (let part = await reader.read(); !part.done && at + part.value.length <= size; part = await reader.read()) {
    data.set(part.value, at);
    at += part.value.length;
    page.postMessage({ loaded: Math.min(0.99, (loaded += part.value.length) / TOTAL) });
  }
  if (!size || at !== size) throw new Error('The voice model did not load completely. Please try again.');
  if (!old) await kept?.put(url, new Response(data, { headers: { 'x-file-size': String(size) } })).catch(() => {});
  return name === 'vocab' || name === 'scores' ? JSON.parse(new TextDecoder().decode(data)) : data;
}

function mp3(sound: Float32Array): ArrayBuffer {
  const encoder = new Mp3Encoder(1, RATE, 96);
  const samples = toInt16(sound);
  const out: BlobPart[] = [];
  for (let at = 0; at < samples.length; at += 1152) out.push(encoder.encodeBuffer(samples.subarray(at, at + 1152)) as BlobPart);
  out.push(encoder.flush() as BlobPart);
  const sizes = out as unknown as Uint8Array[];
  const whole = new Uint8Array(sizes.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of sizes) { whole.set(part, at); at += part.length; }
  return whole.buffer;
}

async function handle(ask: Ask) {
  try {
    if (ask.do === 'hear') {
      page.postMessage({ id: ask.id, heard: await hearVoice(ort, load, ask.recording) });
      return;
    }
    if (ask.do === 'learn') {
      loaded = HEARING;
      voice = await createVoice(ort, load, ask.heard);
      page.postMessage({ id: ask.id });
      return;
    }
    if (!voice) throw new Error('The voice is not ready yet.');
    const sound = tidyLine(await voice.say(sayNumbers(ask.text)));
    if (!sound) throw new Error('No sound came out for this line.');
    const data = mp3(sound);
    page.postMessage({ id: ask.id, mp3: data }, [data]);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    page.postMessage({ id: ask.id, error: /memory|allocat/i.test(text) ? 'This computer ran out of memory. Close other tabs and apps, then try again.' : text });
  }
}

// One thing at a time, in the order it was asked.
let queue = Promise.resolve();
page.onmessage = (event) => { queue = queue.then(() => handle(event.data)); };
