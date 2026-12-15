import { failure, json, LearningError } from '@/lib/learning/server';
import { requireGuideSessionContext } from '@/lib/guide/session-engine';
import { readLastNightPlan } from '@/lib/guide/exam-finishing';

export async function GET(request: Request) {
  try {
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;

    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');
    if (!subjectId) throw new LearningError(400, 'Subject ID is required.');

    return json(await readLastNightPlan(ctx.db, ctx.profile, subjectId));
  } catch (error) {
    return failure(error);
  }
}
