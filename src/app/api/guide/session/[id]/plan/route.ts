import { failure, json } from '@/lib/learning/server';
import {
  getLockieSessionPlan,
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
    return json(await getLockieSessionPlan(ctx.db, ctx.profile.id, ctx.profile.semester, id));
  } catch (error) {
    return failure(error);
  }
}
