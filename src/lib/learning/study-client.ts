import type { StudyCitation } from '@/types';
import { readEvents } from './sse.mjs';
import type { PackInput } from './study-pack-types';
import type { StudyPracticeItem, StudyQuizItem } from './study-activities';
import { studyGenerationMessage } from './study-search.mjs';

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
  generating: 'Waiting for AI tutor…',
  answering: 'Writing your response…',
  fallback: 'Trying a faster model…',
  retrying: 'AI service is busy. Retrying this chapter…',
  validating: 'Checking citations and source access…',
};

export class StudyRequestError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'StudyRequestError';
  }
}

function requestError(data: { error?: unknown; code?: unknown } | null) {
  const code = typeof data?.code === 'string' ? data.code : 'AI_UNAVAILABLE';
  const fallback = typeof data?.error === 'string' ? data.error : 'The study request failed. Retry this request.';
  return new StudyRequestError(code, studyGenerationMessage(code, fallback));
}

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
    throw requestError(data);
  }
  for await (const event of readEvents(response.body, signal)) {
    if (event.type === 'progress' && phases[event.phase]) progress(phases[event.phase]);
    if (event.type === 'result') return event.result;
    if (event.type === 'error') throw requestError({ error: event.error, code: event.code });
  }
  throw new StudyRequestError('AI_CONNECTION_INTERRUPTED', 'The connection ended before the response arrived. Your saved work is safe; retry when the connection is stable.');
}
