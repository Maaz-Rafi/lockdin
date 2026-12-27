import { failure, json, mutationOrigin } from '@/lib/learning/server';
import {
  requireGuideSessionContext,
  transitionLockieSession,
  type ConfidencePath,
  type SessionStage,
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

    const body = (await request.json().catch(() => ({}))) as {
      toStage: SessionStage;
      confidencePath?: ConfidencePath;
      topicId?: string | null;
      chapterIds?: string[];
      scopeMode?: string;
      requestId?: string | null;
    };

    return json(publicSessionPayload(await withSessionAccess(ctx.db, ctx.profile.id, id, () => transitionLockieSession(ctx.db, ctx.profile, id, {
      toStage: body.toStage,
      confidencePath: body.confidencePath,
      topicId: body.topicId,
      chapterIds: body.chapterIds,
      scopeMode: body.scopeMode,
      requestId: body.requestId,
    }))));
  } catch (error) {
    return failure(error);
  }
}
