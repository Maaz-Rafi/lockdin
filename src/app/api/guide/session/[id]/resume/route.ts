import { failure, json, mutationOrigin } from '@/lib/learning/server';
import {
  requireGuideSessionContext,
  resumeLockieSession,
  withSessionAccess,
} from '@/lib/guide/session-engine';
import { publicSessionPayload } from '@/lib/guide/session-public.mjs';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    mutationOrigin(request);
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;
    const { id } = await context.params;
    return json(publicSessionPayload(await withSessionAccess(ctx.db, ctx.profile.id, id, () => resumeLockieSession(ctx.db, ctx.profile.id, id))));
  } catch (error) {
    return failure(error);
  }
}
