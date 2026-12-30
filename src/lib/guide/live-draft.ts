import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { failure, json } from '@/lib/learning/server';

const listening = new AsyncLocalStorage<(text: string) => void>();
/** Where to send what Lockie has written so far, when the student is watching this reply being made. */
export const draftListener = () => listening.getStore();

export type ReplyStatus = { phase: string; message: string };

/**
 * Runs one step of a Lockie chat. A browser that asks for an event stream sees the words while they are
 * written (`draft`), then the finished turn (`done`). Everyone else gets the plain JSON answer at the end.
 */
export function liveReply(request: Request, run: () => Promise<unknown>, first?: ReplyStatus[], waiting?: ReplyStatus): Promise<Response> | Response {
  if (!(request.headers.get('accept') ?? '').includes('text/event-stream'))
    return run().then((result) => json(result));
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) => {
        // The student may be gone. The step is still finished, so it is there when they come back.
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch {}
      };
      let shown = '';
      let last = 0;
      const draft = (text: string) => {
        const now = Date.now();
        if (now - last < 150) return;
        last = now;
        let at = 0;
        while (at < shown.length && at < text.length && shown[at] === text[at]) at += 1;
        if (at === shown.length && at === text.length) return;
        send({ type: 'draft', at, text: text.slice(at) });
        shown = text;
      };
      const alive = setInterval(() => send({ type: 'status', ...waiting }), 5000);
      try {
        for (const status of first ?? [{ phase: 'start', message: '' }]) send({ type: 'status', ...status });
        send({ type: 'done', data: await listening.run(draft, run) });
      } catch (error) {
        send({ type: 'error', ...(await failure(error).json()) });
      } finally {
        clearInterval(alive);
        try { controller.close(); } catch {}
      }
    },
  });
  return new Response(stream, {
    // "no-transform" keeps every proxy from holding words back to compress them.
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store, no-transform', 'X-Accel-Buffering': 'no' },
  });
}
