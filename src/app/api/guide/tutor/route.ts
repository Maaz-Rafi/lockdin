import { failure, json } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { tutorCatalog } from '@/lib/tutor/server';

export async function GET() {
  try {
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();
    return json(await tutorCatalog(context.db, context.profile));
  } catch (error) {
    return failure(error);
  }
}
