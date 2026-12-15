import { body, failure, json, LearningError, mutationOrigin } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';

export async function POST(request: Request) {
  try {
    const context = await guideContext();
    mutationOrigin(request);
    if (!context.guideSettings.enabled) return guideDisabledResponse();

    const input = (await body(request, 1024)) as Record<string, unknown>;
    const eventType = input.eventType === 'dismissed' || input.eventType === 'clicked' ? input.eventType : null;
    const featureKey = typeof input.featureKey === 'string' ? input.featureKey.trim().slice(0, 64) : '';
    const sessionKey = typeof input.sessionKey === 'string' ? input.sessionKey.trim().slice(0, 120) : '';
    if (!eventType || !featureKey || !sessionKey) {
      throw new LearningError(400, 'Invalid nudge event.');
    }

    await context.db.from('guide_nudge_events').insert({
      user_id: context.profile.id,
      session_key: sessionKey,
      feature_key: featureKey,
      event_type: eventType,
    });

    return json({ success: true });
  } catch (error) {
    return failure(error);
  }
}
