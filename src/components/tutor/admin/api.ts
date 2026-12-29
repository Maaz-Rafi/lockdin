import type { Beat, Lesson } from '@/lib/tutor/types';

export type ChapterRow = {
  id: string; name: string; number: number; files: string[]; /** Written before deep lessons existed. */ old: boolean; /** How many topics it has when that is over the limit, otherwise 0. */ tooMany: number; status: 'idle' | 'running' | 'failed' | 'ready';
  step: string; done: number; total: number; error: string; live: boolean; liveTopics: number; draft: boolean; cost: number;
  voice: 'google' | 'puck' | null; recording: { done: number; total: number } | null; voiceNote: string;
};
type VoiceState = { ready: boolean; note: string };
export type VoiceUsage = {
  chapterChars: number; doubtChars: number; limit: number; doubtLimit: number; resetAt: string; puckInr: number;
};
export type Overview = {
  writer: boolean; voices: { own: boolean; google: VoiceState; puck: VoiceState; usage: VoiceUsage }; tutorInr: number;
  subjects: Array<{ id: string; name: string; semester: number | null; chapters: ChapterRow[] }>;
};
/** One thing the chapter contains. taught is null for topics nobody has checked. */
export type CoveredPoint = { text: string; /** Every small thing that is taught as part of it. */ parts: string[]; taught: boolean | null; syllabus: boolean; web: boolean };
export type AdminTopic = { id: string; position: number; title: string; lesson: Lesson | null; points: CoveredPoint[]; voice: 'google' | 'puck' | null; /** Set when it plays in the cloned voice. */ own: string | null; edited_at: string | null };
export type SavedDoubt = { id: string; topic_id: string; question: string; used: number; answer: { beats: Beat[] } };
export type ChapterDetail = {
  unitId: string; name: string; status: ChapterRow['status']; step: string; error: string; live: boolean; everLive: boolean; writeInr: number; voiceInr: number; voiceChars: number;
  recording: { done: number; total: number } | null; voiceNote: string;
  sources: Array<{ letter: string; title: string }> | null; topics: AdminTopic[]; doubts: SavedDoubt[];
};

export async function adminTutor<T>(unitId = '', input?: object): Promise<T> {
  const response = await fetch(`/api/admin/tutor${unitId ? `/${unitId}` : ''}`, {
    cache: 'no-store',
    ...(input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}),
  }).catch(() => { throw new Error('The connection dropped. Please try again.'); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'That did not work. Please try again.');
  return data as T;
}
export const problem = (error: unknown) => (error instanceof Error ? error.message : 'That did not work. Please try again.');
export const rupees = (value: number) => `₹${value.toFixed(2)}`;
export const FILE_NAMES: Record<string, string> = { P: "Professor's PPT", L: 'Premium notes', S: 'Short notes', E: 'Explain the PPT' };
export const box = 'min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4';
export const field = 'w-full min-w-0 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2 text-sm';
export const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-medium hover:border-[var(--accent)] disabled:opacity-50';
export const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50';
