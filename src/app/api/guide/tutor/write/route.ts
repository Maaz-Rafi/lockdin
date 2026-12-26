import { body, failure, json, mutationOrigin, rateLimit } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { tutorAccess } from '@/lib/tutor/access';
import { markWritten } from '@/lib/tutor/server';
import { tutorViewer } from '@/lib/tutor/viewer';

/** Marks the written question of a lesson. Admin's preview uses the same marking, paid by LOCKD.IN. */
export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const input = await body(request, 8000);
    if (input.preview === true) {
      const { db } = await tutorViewer(true);
      return json(await markWritten(db, { admin: true }, { topicId: input.topicId, n: input.n, answer: input.answer }));
    }
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();
    await rateLimit(context.db, `tutor-write:${context.profile.id}`, 10);
    const access = await tutorAccess(context.db, context.profile.id, context.paid);
    return json(await markWritten(context.db, { student: context.profile.id, access }, { topicId: input.topicId, n: input.n, answer: input.answer }));
  } catch (error) {
    return failure(error);
  }
}
