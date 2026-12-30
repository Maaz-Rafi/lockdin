import { failure, mutationOrigin } from '@/lib/learning/server';
import {
  actionLockieSession,
  requireGuideSessionContext,
  withSessionAccess,
} from '@/lib/guide/session-engine';
import { liveReply } from '@/lib/guide/live-draft';
import { publicSessionPayload } from '@/lib/guide/session-public.mjs';

const FIRST = [
  { phase: 'resolving_context', message: 'Finding your spot 📍' },
  { phase: 'retrieving_notes', message: 'Raiding your chapter notes 📚' },
];
const WAITING = { phase: 'drafting_lesson', message: 'Lockie is cooking up your explanation 🧑‍🍳' };

export const maxDuration = 120;

/** Plain JSON, or `text/event-stream` for a browser that wants to see the words while they are written. */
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
    return await liveReply(
      request,
      async () => publicSessionPayload(await withSessionAccess(ctx.db, ctx.profile.id, id, () => actionLockieSession(ctx.db, ctx.profile, id, body))),
      FIRST,
      WAITING,
    );
  } catch (error) {
    return failure(error);
  }
}
