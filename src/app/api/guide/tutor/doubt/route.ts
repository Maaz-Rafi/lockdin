import { body, failure, mutationOrigin, rateLimit } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { tutorAccess } from '@/lib/tutor/access';
import { answerDoubt } from '@/lib/tutor/server';

/** Sends the answer line by line: `beat` for every finished line, then `done` or `error`. */
export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();
    const [input, access] = await Promise.all([
      body(request, 12000),
      tutorAccess(context.db, context.profile.id, context.paid),
      rateLimit(context.db, `tutor-doubt:${context.profile.id}`, 12),
    ]);
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: object) => {
          // The student may be gone. The answer is still finished and saved for the next time they open this board.
          try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch {}
        };
        const alive = setInterval(() => send({ type: 'wait' }), 8000);
        try {
          send({ type: 'wait' });
          const reply = await answerDoubt(context.db, context.profile, {
            topicId: input.topicId, after: input.after, question: input.question, quick: input.quick,
          }, access, send);
          send({ type: 'done', ...reply });
        } catch (error) {
          send({ type: 'error', ...(await failure(error).json()) });
        } finally {
          clearInterval(alive);
          try { controller.close(); } catch {}
        }
      },
    });
    return new Response(stream, {
      // "no-transform" keeps every proxy from holding lines back to compress them.
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'private, no-store, no-transform', 'X-Accel-Buffering': 'no' },
    });
  } catch (error) {
    return failure(error);
  }
}
