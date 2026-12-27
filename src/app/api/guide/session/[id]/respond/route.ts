import { failure, json, mutationOrigin } from '@/lib/learning/server';
import {
  requireGuideSessionContext,
  respondLockieSession,
  withSessionAccess,
} from '@/lib/guide/session-engine';
import { publicSessionPayload } from '@/lib/guide/session-public.mjs';

export const maxDuration = 60;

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
      message?: string;
      answer?: string | number | null;
      questionId?: string | null;
      requestId?: string | null;
    };

    return json(publicSessionPayload(await withSessionAccess(ctx.db, ctx.profile.id, id, () => respondLockieSession(ctx.db, ctx.profile, id, body))));
  } catch (error) {
    return failure(error);
  }
}
