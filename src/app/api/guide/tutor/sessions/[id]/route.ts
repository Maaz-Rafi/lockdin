import { body, failure, json, LearningError, mutationOrigin } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { tutorAccess } from '@/lib/tutor/access';
import { isId, readSession, saveSession } from '@/lib/tutor/server';

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();
    return json(await readSession(context.db, context.profile.id, (await params).id, await tutorAccess(context.db, context.profile.id, context.paid)));
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    mutationOrigin(request);
    const context = await guideContext();
    const input = await body(request, 60000);
    const earned = await saveSession(context.db, context.profile.id, (await params).id, input.state, () => tutorAccess(context.db, context.profile.id, context.paid));
    return json({ saved: true, earned });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    mutationOrigin(request);
    const context = await guideContext();
    const { id } = await params;
    if (!isId(id)) throw new LearningError(404, 'That board is not in your history any more.');
    const { error } = await context.db.from('tutor_sessions').delete().eq('id', id).eq('student_id', context.profile.id);
    if (error) throw new LearningError(503, 'That board could not be deleted. Please try again.');
    return json({ deleted: true });
  } catch (error) {
    return failure(error);
  }
}
