import { failure, json, mutationOrigin } from '@/lib/learning/server';
import {
  actionLockieSession,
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

    const body = (await request.json().catch(() => ({}))) as {
      action: string;
      payload?: Record<string, unknown>;
      requestId?: string | null;
    };

    return json(await actionLockieSession(ctx.db, ctx.profile, id, body));
  } catch (error) {
    return failure(error);
  }
}
