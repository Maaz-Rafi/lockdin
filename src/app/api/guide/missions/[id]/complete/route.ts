import { failure, json, mutationOrigin } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { completeStudentMission } from '@/lib/guide/plans-server';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await guideContext();
    mutationOrigin(request);
    if (!context.guideSettings.enabled) return guideDisabledResponse();

    const { id } = await params;
    const result = await completeStudentMission(context.db, context.profile.id, id);
    return json(result);
  } catch (error) {
    return failure(error);
  }
}
