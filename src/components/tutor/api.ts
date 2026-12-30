import { hubFetch } from '@/components/hub/ui';
import { readEvents } from '@/lib/learning/sse.mjs';
import type { Marking } from '@/lib/guide/answer-marking.mjs';
import type { Beat, Earned, SessionState, Show, TutorSession } from '@/lib/tutor/types';

export type CatalogChapter = { id: string; number: number; name: string; topics: string[]; /** Topics finished on any board. */ done: number; /** Ticked off on the whole site. */ complete: boolean };
export type CatalogSubject = { id: string; name: string; chapters: CatalogChapter[] };
export type PastBoard = { id: string; title: string; subject: string; topics: number; done: number; updatedAt: string };
export type Catalog = { subjects: CatalogSubject[]; sessions: PastBoard[]; /** Boards of other semesters, kept but not listed. */ otherSemester?: number; access: { premium: boolean; freeUnit: string | null } };

const send = async <T,>(url: string, method: string, input?: object, wait = 45000): Promise<T> => {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: input ? JSON.stringify(input) : undefined,
    signal: AbortSignal.timeout(wait),
  }).catch(() => {
    throw new Error('Your internet blinked. Check the connection and try again.');
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? 'That did not work. Please try again.');
  return data as T;
};

export const loadCatalog = () => hubFetch<Catalog>('/api/guide/tutor');
export const startBoard = (chapters: string[]) => send<TutorSession>('/api/guide/tutor/sessions', 'POST', { chapters });
export const openBoard = (id: string) => send<TutorSession>(`/api/guide/tutor/sessions/${id}`, 'GET');
export const deleteBoard = (id: string) => send(`/api/guide/tutor/sessions/${id}`, 'DELETE');
type DoubtLine = { id: string; i: number; beat: Beat };
type DoubtEvent = ({ type: 'beat' } & DoubtLine) | { type: 'wait' | 'look' } | { type: 'error'; error: string }
  | { type: 'done'; id: string; beats: Beat[]; /** Only lesson lines: no AI could answer, so the doubt should be asked again. */ again?: boolean };

/**
 * Asks a doubt. `onLine` gets every line as soon as Lockie finished writing it. When the connection
 * breaks half-way, the lines that did arrive are the answer.
 */
export async function askDoubt(
  input: { topicId: string; after: number; question?: string; quick?: string },
  onLine: (line: DoubtLine) => void,
  onLook: () => void,
): Promise<{ again: boolean }> {
  const lost = new Error('Your internet blinked. Your doubt is still in the box, so just send it again.');
  const quiet = new AbortController();
  let timer = setTimeout(() => quiet.abort(), 30000);
  let lines = 0;
  const line = (id: string, i: number, beat: Beat) => {
    if (i !== lines) return;
    lines += 1;
    onLine({ id, i, beat });
  };
  try {
    const response = await fetch('/api/guide/tutor/doubt', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal: quiet.signal,
    }).catch(() => { throw lost; });
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? 'That did not work. Please send it again.');
    let failed: Error | null = null;
    try {
      for await (const event of readEvents(response.body, quiet.signal) as AsyncIterable<DoubtEvent>) {
        clearTimeout(timer);
        timer = setTimeout(() => quiet.abort(), 30000);
        if (event.type === 'beat') line(event.id, event.i, event.beat);
        else if (event.type === 'look') onLook();
        else if (event.type === 'error') failed = new Error(event.error);
        else if (event.type === 'done') {
          event.beats.forEach((beat, i) => line(event.id, i, beat));
          return { again: event.again === true };
        }
      }
    } catch { /* the lines that came through still count */ }
    if (!lines) throw failed ?? lost;
    return { again: false };
  } finally {
    clearTimeout(timer);
  }
}
export const markAnswer = (input: { topicId: string; n: number; answer: string; preview?: boolean }) =>
  send<{ marking?: Marking; help?: Beat }>('/api/guide/tutor/write', 'POST', input, 70000);

/** Also works while the page is closing. Tells the rest of the site when it earned XP or finished a chapter. */
export async function saveBoard(id: string, state: SessionState): Promise<Earned | null> {
  const response = await fetch(`/api/guide/tutor/sessions/${id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state }), keepalive: true,
  }).catch(() => null);
  if (!response?.ok) return null;
  const { earned } = (await response.json().catch(() => ({}))) as { earned?: Earned };
  if (earned?.xp) window.dispatchEvent(new Event('student-xp-changed'));
  if (earned?.chapters.length) window.dispatchEvent(new Event('chapter-progress-saved'));
  return earned ?? null;
}

/** Changes when the words change, or the voice does, so the browser's cache never plays an old recording. */
const stamp = (text: string) => {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
};
export const voiceUrl = (query: Record<string, string>, text: string, voice = '') =>
  `/api/guide/tutor/voice?${new URLSearchParams({ ...query, v: stamp(voice + text) })}`;
export const pictureUrl = (show: Show | undefined, topic: string, ref: string, preview: boolean) =>
  show?.t === 'slide' || (show?.t === 'picture' && show.id)
    ? `/api/guide/tutor/picture?${new URLSearchParams({
        topic, ref, v: show.t === 'slide' ? `${show.version ?? ''}-${show.page}` : show.id!, ...(preview ? { preview: '1' } : {}),
      })}`
    : null;
