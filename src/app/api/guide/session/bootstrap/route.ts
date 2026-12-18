import { failure, json } from '@/lib/learning/server';
import { bootstrapLockieSession, requireGuideSessionContext } from '@/lib/guide/session-engine';

export async function GET(request: Request) {
  try {
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;

    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');
    const sessionId = url.searchParams.get('sessionId');
    const data = await bootstrapLockieSession(ctx.db, ctx.profile, subjectId, sessionId);
    return json(data);
  } catch (error) {
    return failure(error);
  }
}
