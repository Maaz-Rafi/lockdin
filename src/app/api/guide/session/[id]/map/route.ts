import { failure, json } from '@/lib/learning/server';
import {
  getLockieSessionMap,
  requireGuideSessionContext,
} from '@/lib/guide/session-engine';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;
    const { id } = await context.params;
    return json(await getLockieSessionMap(ctx.db, ctx.profile.id, id));
  } catch (error) {
    return failure(error);
  }
}
