import { failure, json, mutationOrigin } from '@/lib/learning/server';
import {
  deleteLockieSession,
  getLockieSession,
  requireGuideSessionContext,
} from '@/lib/guide/session-engine';
import { publicSessionPayload } from '@/lib/guide/session-public.mjs';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;
    const { id } = await context.params;
    return json(publicSessionPayload(await getLockieSession(ctx.db, ctx.profile.id, id)));
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    mutationOrigin(request);
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;
    const { id } = await context.params;
    return json(await deleteLockieSession(ctx.db, ctx.profile.id, id));
  } catch (error) {
    return failure(error);
  }
}
