import 'server-only';
import { LearningError } from './server';

export type StudyPhase = 'retrieving' | 'generating' | 'answering' | 'fallback' | 'retrying' | 'validating';
export type ReportStudyPhase = (phase: StudyPhase) => void;

export function studyEvents(requestSignal: AbortSignal, run: (signal: AbortSignal, report: ReportStudyPhase) => Promise<unknown>) {
  const cancellation = new AbortController();
  const signal = AbortSignal.any([requestSignal, cancellation.signal]);
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (event: object) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      const heartbeat = setInterval(() => send({ type: 'heartbeat' }), 8000);
      try {
        const result = await run(signal, phase => send({ type: 'progress', phase }));
        send({ type: 'result', result });
      } catch (error) {
        send({
          type: 'error',
          error: error instanceof LearningError ? error.message : 'The study request could not be completed. Retry this request.',
          code: error instanceof LearningError ? error.code : 'AI_UNAVAILABLE',
        });
      } finally {
        clearInterval(heartbeat);
        if (!cancellation.signal.aborted) controller.close();
      }
    },
    cancel() { cancellation.abort(); },
  });
  return new Response(body, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store, no-transform', 'X-Content-Type-Options': 'nosniff' },
  });
}
