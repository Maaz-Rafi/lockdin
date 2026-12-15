import { failure, json, mutationOrigin } from '@/lib/learning/server';
import {
  requireGuideSessionContext,
  transitionLockieSession,
  type ConfidencePath,
  type SessionStage,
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
      toStage: SessionStage;
      confidencePath?: ConfidencePath;
      topicId?: string | null;
      chapterIds?: string[];
      scopeMode?: string;
      requestId?: string | null;
    };

    return json(await transitionLockieSession(ctx.db, ctx.profile, id, body));
  } catch (error) {
    return failure(error);
  }
}
