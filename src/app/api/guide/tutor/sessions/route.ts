import { body, failure, json, mutationOrigin, rateLimit } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { tutorAccess } from '@/lib/tutor/access';
import { createSession } from '@/lib/tutor/server';

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();
    await rateLimit(context.db, `tutor-start:${context.profile.id}`, 20);
    const input = await body(request, 4000);
    const access = await tutorAccess(context.db, context.profile.id, context.paid);
    return json(await createSession(context.db, context.profile, Array.isArray(input.chapters) ? input.chapters.map(String) : [], access));
  } catch (error) {
    return failure(error);
  }
}
