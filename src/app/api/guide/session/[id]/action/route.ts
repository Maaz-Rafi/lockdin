import { failure, json, mutationOrigin } from '@/lib/learning/server';
import {
  actionLockieSession,
  requireGuideSessionContext,
  withSessionAccess,
} from '@/lib/guide/session-engine';
import { publicSessionPayload } from '@/lib/guide/session-public.mjs';

function sseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export const maxDuration = 120;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    mutationOrigin(request);
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;
    const { id } = await context.params;

    const body = (await request.json().catch(() => ({}))) as {
      action: string;
      payload?: Record<string, unknown>;
      requestId?: string | null;
    };

    const wantsStream = (request.headers.get('accept') || '').includes('text/event-stream');
    if (!wantsStream) {
      return json(publicSessionPayload(await withSessionAccess(ctx.db, ctx.profile.id, id, () => actionLockieSession(ctx.db, ctx.profile, id, body))));
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: string, payload: unknown) => {
          if (request.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(sseEvent(event, payload)));
          } catch {
            // Stream closed by client
          }
        };

        try {
          send('status', { phase: 'resolving_context', message: 'Finding your spot 📍' });
          const heartbeat = setInterval(() => {
            send('status', { phase: 'drafting_lesson', message: 'Lockie is cooking up your explanation 🧑‍🍳' });
          }, 4000);

          try {
            send('status', { phase: 'retrieving_notes', message: 'Raiding your chapter notes 📚' });
            const result = await withSessionAccess(ctx.db, ctx.profile.id, id, () => actionLockieSession(ctx.db, ctx.profile, id, body));
            if (!request.signal.aborted) {
              send('final', publicSessionPayload(result));
            }
          } finally {
            clearInterval(heartbeat);
          }
        } catch (err) {
          send('error', {
            message: err instanceof Error ? err.message : 'Lockie could not finish this step. Please retry.',
          });
        } finally {
          try {
            controller.close();
          } catch {
            // Already closed
          }
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    return failure(error);
  }
}
