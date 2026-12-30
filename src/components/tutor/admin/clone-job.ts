import type { Answer, Ask, Done, Heard } from './clone.worker';

/**
 * The cloned voice at work. It lives outside the page's components, so making a chapter goes on while
 * Admin looks at other pages. Closing or reloading the tab stops it; finished lines are kept.
 */
export type Job = {
  phase: 'idle' | 'loading' | 'working';
  /** 0 to 1 while the voice model loads. */
  loaded: number;
  chapter: string; done: number; total: number;
  /** Seconds one worker needs per letter, learned while working and remembered on this computer. */
  pace: number;
  /** Lines made at the same time. Each one keeps about 0.7 GB and one processor core busy. */
  hands: number;
  left: number;
  error: string;
  /** Goes up whenever a chapter is done, so the list is read again. */
  finished: number;
};

const IDLE: Job = { phase: 'idle', loaded: 0, chapter: '', done: 0, total: 0, pace: 0.09, hands: 1, left: 0, error: '', finished: 0 };
const kept = (name: string) => {
  try {
    return Number(localStorage.getItem(`lockie-voice-${name}`)) || 0;
  } catch {
    return 0;
  }
};
const keep = (name: string, value: number) => {
  try {
    localStorage.setItem(`lockie-voice-${name}`, String(value));
  } catch {
    // Only a convenience.
  }
};
/** At most half of the processor, so the laptop stays usable, and two lines when it has little memory. */
export const mostHands = () => {
  if (typeof navigator === 'undefined') return 1;
  const most = Math.min(4, Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / 2)));
  return ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 ? Math.min(2, most) : most;
};
let job: Job = typeof window === 'undefined' ? IDLE
  : { ...IDLE, pace: kept('pace') || IDLE.pace, hands: Math.min(mostHands(), kept('hands') || 3) };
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

export function setHands(hands: number) {
  if (job.phase !== 'idle') return;
  keep('hands', hands);
  set({ hands });
}
/** Seconds these letters take. Lines at the same time slow each other down a little. */
export const timeFor = (letters: number, { pace, hands }: Job) => (letters * pace) / (hands === 1 ? 1 : hands * 0.9);

type Hand = { worker: Worker; ready: boolean; waiting: Map<number, { resolve: (answer: Done) => void; reject: (reason: Error) => void }> };
let team: Hand[] = [];
/** The voice in use, as the model remembers it. */
let known: { tag: string; heard: Heard } | null = null;
let count = 0;
let stopping = false;

function letGo(hand: Hand, reason: string) {
  hand.worker.terminate();
  team = team.filter((one) => one !== hand);
  for (const { reject } of hand.waiting.values()) reject(new Error(reason));
  hand.waiting.clear();
}
const dismiss = (reason: string) => { for (const hand of [...team]) letGo(hand, reason); };

function hire(): Hand {
  const hand: Hand = { worker: new Worker(new URL('./clone.worker.ts', import.meta.url), { type: 'module' }), ready: false, waiting: new Map() };
  hand.worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    if ('loaded' in data) {
      if (job.phase === 'loading') set({ loaded: data.loaded });
      return;
    }
    const one = hand.waiting.get(data.id);
    hand.waiting.delete(data.id);
    if ('error' in data) one?.reject(new Error(data.error));
    else one?.resolve(data);
  };
  hand.worker.onerror = () => letGo(hand, 'This browser could not start the voice. Please use Chrome or Edge on a laptop.');
  team.push(hand);
  return hand;
}

type Request = Ask extends infer One ? (One extends { id: number } ? Omit<One, 'id'> : never) : never;
const ask = (hand: Hand, request: Request) => new Promise<Done>((resolve, reject) => {
  const id = ++count;
  hand.waiting.set(id, { resolve, reject });
  hand.worker.postMessage({ ...request, id } as Ask);
});
async function prepare(hand: Hand) {
  if (hand.ready) return;
  await ask(hand, { do: 'learn', heard: known!.heard });
  hand.ready = true;
}

/** The model listens to a recording once. After this the first worker can speak. */
async function learn(tag: string, recording: () => Promise<Float32Array>): Promise<Hand> {
  if (known?.tag === tag && team[0]?.ready) return team[0];
  set({ phase: 'loading', loaded: 0 });
  dismiss('Stopped.');
  if (known?.tag !== tag) {
    const sound = await recording();
    if (stopping) throw new Error('Stopped.');
    // Listening takes about 2 GB for some seconds. Ending that worker is the only way to get the memory back.
    const { heard } = await ask(hire(), { do: 'hear', recording: sound });
    known = { tag, heard: heard! };
    dismiss('Stopped.');
  }
  const first = hire();
  await prepare(first);
  return first;
}

/** Says one line with a recording, to hear how it sounds. */
export async function trySaying(tag: string, recording: () => Promise<Float32Array>, text: string): Promise<Blob> {
  if (job.phase !== 'idle') throw new Error('Lockie is busy with a chapter. Stop it first.');
  stopping = false;
  try {
    const hand = await learn(tag, recording);
    set({ phase: 'working', chapter: '' });
    return new Blob([(await ask(hand, { do: 'say', text })).mp3!], { type: 'audio/mpeg' });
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

const SILENT = 'No sound came out for this line.';
/** Several workers take lines from one pile. Each saves its last line while it already speaks the next one. */
async function makeLines(voice: string, lines: Array<{ key: string; words: string }>) {
  const pile = [...lines];
  const work = async (hand: Hand, leader: boolean) => {
    let saving: Promise<void> = Promise.resolve();
    try {
      await prepare(hand);
    } catch (reason) {
      if (leader) throw reason;
      letGo(hand, 'Stopped.');
      return;
    }
    for (let line = pile.shift(); line && !stopping; line = pile.shift()) {
      const { key, words } = line;
      const started = performance.now();
      let mp3: ArrayBuffer | undefined;
      try {
        ({ mp3 } = await ask(hand, { do: 'say', text: words }));
      } catch (reason) {
        if (reason instanceof Error && reason.message === SILENT) {
          // One line without sound is tried again next time.
          set({ done: job.done + 1, left: job.left - words.length, error: 'Some lines came out silent. Press the button again to make them.' });
          continue;
        }
        if (leader) throw reason;
        // A helper that ran out of memory leaves, and the others make its line.
        pile.unshift(line);
        letGo(hand, 'Stopped.');
        break;
      }
      const pace = (performance.now() - started) / 1000 / words.length;
      await saving;
      saving = send(`?voice=${voice}&line=${key}`, mp3!).then(() => set({ done: job.done + 1, left: job.left - words.length, pace: job.pace * 0.9 + pace * 0.1 }));
      // Looked at on the next round. Until then it must not count as an error nobody handles.
      saving.catch(() => {});
    }
    await saving;
  };
  const hands = Math.min(job.hands, lines.length);
  for (const extra of team.slice(Math.max(1, hands))) letGo(extra, 'Stopped.');
  while (team.length < hands) hire();
  const [leader, ...helpers] = team;
  if (!leader) return;
  await Promise.all([work(leader, true), ...helpers.map((hand) => work(hand, false))]);
  // A helper may have left its line behind after the first worker was done.
  if (pile.length && !stopping) await work(leader, true);
  keep('pace', job.pace);
}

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
      if (stopping) return;
      if (lines.length) await learn(voice, recording);
      set({ phase: 'working', chapter: chapter.name, done: 0, total: lines.length, left: lines.reduce((sum, line) => sum + line.words.length, 0) });
      await makeLines(voice, lines);
      if (stopping) return;
      set({ finished: job.finished + 1 });
    }
  } catch (reason) {
    if (!stopping) set({ error: reason instanceof Error ? reason.message : 'That did not work. Please try again.' });
  } finally {
    // Gives the computer its memory back.
    dismiss('Stopped.');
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
