import type { Answer, Ask, Done } from './clone.worker';

/**
 * The cloned voice at work. It lives outside the page's components, so making a chapter goes on while
 * Admin looks at other pages. Closing or reloading the tab stops it; finished lines are kept.
 */
export type Job = {
  phase: 'idle' | 'loading' | 'working';
  /** 0 to 1 while the voice model loads. */
  loaded: number;
  chapter: string; done: number; total: number;
  /** Computer seconds per letter, learned while working. */
  pace: number;
  left: number;
  error: string;
  /** Goes up whenever a chapter is done, so the list is read again. */
  finished: number;
};

const IDLE: Job = { phase: 'idle', loaded: 0, chapter: '', done: 0, total: 0, pace: 0.09, left: 0, error: '', finished: 0 };
let job = IDLE;
const listeners = new Set<() => void>();
export const readJob = () => job;
export const idleJob = () => IDLE;
export const onJob = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const set = (patch: Partial<Job>) => {
  job = { ...job, ...patch };
  for (const listener of listeners) listener();
};

let worker: Worker | null = null;
let knows = '';
let count = 0;
let stopping = false;
const waiting = new Map<number, { resolve: (answer: Done) => void; reject: (reason: Error) => void }>();

function dismiss(reason: string) {
  worker?.terminate();
  worker = null;
  knows = '';
  for (const { reject } of waiting.values()) reject(new Error(reason));
  waiting.clear();
}

type Request = Ask extends infer One ? (One extends { id: number } ? Omit<One, 'id'> : never) : never;
function ask(request: Request) {
  if (!worker) {
    worker = new Worker(new URL('./clone.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('loaded' in data) { set({ loaded: data.loaded }); return; }
      const one = waiting.get(data.id);
      waiting.delete(data.id);
      if ('error' in data) one?.reject(new Error(data.error));
      else one?.resolve(data);
    };
    worker.onerror = () => dismiss('This browser could not start the voice. Please use Chrome or Edge on a laptop.');
  }
  const id = ++count;
  return new Promise<Done>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ ...request, id } as Ask);
  });
}

/** The model listens to a recording once, then stays ready until another one is used. */
async function learn(tag: string, recording: () => Promise<Float32Array>) {
  if (worker && knows === tag) return;
  // A fresh worker for another recording, because the old one still holds about 1 GB.
  if (worker) dismiss('Stopped.');
  set({ phase: 'loading', loaded: 0 });
  const sound = await recording();
  if (stopping) throw new Error('Stopped.');
  // Listening takes about 2 GB for some seconds. Ending that worker is the only way to get the memory back.
  const { heard } = await ask({ do: 'hear', recording: sound });
  dismiss('Stopped.');
  await ask({ do: 'learn', heard: heard! });
  knows = tag;
}

/** Says one line with a recording, to hear how it sounds. */
export async function trySaying(tag: string, recording: () => Promise<Float32Array>, text: string): Promise<Blob> {
  if (job.phase !== 'idle') throw new Error('Lockie is busy with a chapter. Stop it first.');
  stopping = false;
  try {
    await learn(tag, recording);
    set({ phase: 'working', chapter: '' });
    return new Blob([(await ask({ do: 'say', text })).mp3!], { type: 'audio/mpeg' });
  } finally {
    set({ phase: 'idle' });
  }
}

const url = '/api/admin/tutor/voice';
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url + path, { cache: 'no-store', ...init }).catch(() => { throw new Error('The connection dropped. Press the button again to go on.'); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || 'That did not work. Please try again.'), { status: response.status });
  return data as T;
}
async function send(path: string, sound: ArrayBuffer) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call(path, { method: 'PUT', headers: { 'Content-Type': 'audio/mpeg' }, body: sound });
    } catch (reason) {
      // A short break in the internet must not end an hour of work, but a clear "no" does.
      const status = (reason as { status?: number }).status;
      if (attempt === 5 || (status && status < 500)) throw reason;
      await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
    }
  }
}

const leaving = (event: BeforeUnloadEvent) => event.preventDefault();

/** Makes every missing line of these chapters, one after the other, and saves each line as soon as it is done. */
export async function makeChapters(chapters: Array<{ id: string; name: string }>, recording: () => Promise<Float32Array>) {
  if (job.phase !== 'idle') return;
  stopping = false;
  set({ phase: 'loading', loaded: 0, error: '', chapter: '', done: 0, total: 0, left: 0 });
  window.addEventListener('beforeunload', leaving);
  // Keeps the screen on, because a sleeping laptop stops working. Not every browser has it.
  const awake = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    for (const chapter of chapters) {
      const { voice, lines } = await call<{ voice: string; lines: Array<{ key: string; words: string }> }>(`?unit=${chapter.id}`);
      let letters = lines.reduce((sum, line) => sum + line.words.length, 0);
      if (!stopping && lines.length) await learn(voice, recording);
      set({ phase: 'working', chapter: chapter.name, done: 0, total: lines.length, left: letters });
      let skipped = '';
      for (const [i, line] of lines.entries()) {
        if (stopping) return;
        const started = performance.now();
        try {
          const { mp3 } = await ask({ do: 'say', text: line.words });
          await send(`?voice=${voice}&line=${line.key}`, mp3!);
        } catch (reason) {
          // One line without sound is tried again next time. Anything else ends the run.
          if (!(reason instanceof Error) || reason.message !== 'No sound came out for this line.') throw reason;
          skipped = 'Some lines came out silent. Press the button again to make them.';
        }
        const pace = (performance.now() - started) / 1000 / line.words.length;
        letters -= line.words.length;
        set({ done: i + 1, left: letters, pace: job.pace * 0.8 + pace * 0.2, error: skipped });
      }
      set({ finished: job.finished + 1 });
    }
  } catch (reason) {
    if (!stopping) set({ error: reason instanceof Error ? reason.message : 'That did not work. Please try again.' });
  } finally {
    window.removeEventListener('beforeunload', leaving);
    void awake?.release().catch(() => {});
    set({ phase: 'idle', finished: job.finished + 1 });
  }
}

/** Stops at once and gives the computer its memory back. */
export function stopMaking() {
  stopping = true;
  dismiss('Stopped.');
}
