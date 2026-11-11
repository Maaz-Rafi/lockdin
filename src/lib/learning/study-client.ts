import type { StudyCitation } from '@/types';
import { readEvents } from './sse.mjs';
import type { PackInput } from './study-pack-types';
import type { StudyPracticeItem, StudyQuizItem } from './study-activities';

export type StudyReply = {
  answer: string;
  citations: StudyCitation[];
  suggestedQuestions?: string[];
  sourceGaps?: string[];
  conversationId?: string;
  packIntent?: NonNullable<PackInput['intent']>;
  clarification?: string;
  quiz?: StudyQuizItem[];
  practice?: StudyPracticeItem[];
  generalAnswer?: string;
};

const phases: Record<string, string> = {
  retrieving: 'Reading indexed passages…',
  generating: 'Waiting for Gemini…',
  answering: 'Gemini is writing your response…',
  fallback: 'Trying a faster Gemini model…',
  retrying: 'Gemini is busy. Retrying this chapter…',
  validating: 'Checking citations and source access…',
};

export async function requestStudy<T = StudyReply>(
  action: 'chat' | 'guide' | 'studio' | 'packs',
  input: object,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<T> {
  const response = await fetch(`/api/study-companion/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(input),
    signal,
  });
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const data = await response.json().catch(() => null);
    if (response.ok && data?.success) return data;
    throw new Error(data?.error || 'The study request failed. Retry this request.');
  }
  for await (const event of readEvents(response.body, signal)) {
    if (event.type === 'progress' && phases[event.phase]) progress(phases[event.phase]);
    if (event.type === 'result') return event.result;
    if (event.type === 'error') throw new Error(event.error);
  }
  throw new Error('The connection ended before the response arrived. Retry this request.');
}
