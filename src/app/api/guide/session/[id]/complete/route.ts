import { failure, json, mutationOrigin } from '@/lib/learning/server';
import {
  completeLockieSession,
  requireGuideSessionContext,
} from '@/lib/guide/session-engine';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    mutationOrigin(request);
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;
    const { id } = await context.params;
    return json(await completeLockieSession(ctx.db, ctx.profile.id, id));
  } catch (error) {
    return failure(error);
  }
}
