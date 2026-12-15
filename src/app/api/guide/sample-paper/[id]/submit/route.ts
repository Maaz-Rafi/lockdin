import { failure, json, mutationOrigin } from '@/lib/learning/server';
import { requireGuideSessionContext } from '@/lib/guide/session-engine';
import { submitSamplePaper } from '@/lib/guide/exam-finishing';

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
      answers?: Record<string, string | number>;
    };

    return json(await submitSamplePaper(ctx.db, ctx.profile, id, body.answers ?? {}));
  } catch (error) {
    return failure(error);
  }
}
