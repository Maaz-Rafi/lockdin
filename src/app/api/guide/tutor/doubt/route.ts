import { body, failure, json, mutationOrigin, rateLimit } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { tutorAccess } from '@/lib/tutor/access';
import { answerDoubt } from '@/lib/tutor/server';

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();
    await rateLimit(context.db, `tutor-doubt:${context.profile.id}`, 12);
    const input = await body(request, 4000);
    return json(await answerDoubt(context.db, context.profile, {
      topicId: input.topicId, after: input.after, question: input.question, quick: input.quick,
    }, await tutorAccess(context.db, context.profile.id, context.paid)));
  } catch (error) {
    return failure(error);
  }
}
