import { failure, json, mutationOrigin } from '@/lib/learning/server';
import { requireGuideSessionContext, startLockieSession } from '@/lib/guide/session-engine';
import { publicSessionPayload } from '@/lib/guide/session-public.mjs';

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;

    const body = (await request.json().catch(() => ({}))) as {
      examId?: string | null;
      subjectId?: string | null;
      chapterId?: string | null;
      topicId?: string | null;
      examType?: 'mid_sem' | 'end_sem' | 'general';
      forceNew?: boolean;
      confirmFree?: boolean;
      requestId?: string | null;
    };

    const result = await startLockieSession(ctx.db, ctx.profile, body);
    if ('blocked' in result && result.blocked) {
      return json(result, 402);
    }
    return json(publicSessionPayload(result));
  } catch (error) {
    return failure(error);
  }
}
