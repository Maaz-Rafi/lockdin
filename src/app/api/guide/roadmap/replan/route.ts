import { randomUUID } from 'node:crypto';
import { body, failure, json, LearningError, mutationOrigin } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { consumeEntitlement } from '@/lib/guide/entitlements-server';
import { runStudentReplan } from '@/lib/guide/plans-server';

export async function POST(request: Request) {
  try {
    const context = await guideContext();
    mutationOrigin(request);
    if (!context.guideSettings.enabled) return guideDisabledResponse();

    const input = (await body(request, 2048)) as Record<string, unknown>;
    const subjectId = typeof input.subjectId === 'string' ? input.subjectId.trim() : '';
    if (!subjectId) throw new LearningError(400, 'Choose a subject to replan.');

    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim().slice(0, 120)
        : randomUUID();

    const entitlement = await consumeEntitlement(
      context.db,
      context.profile.id,
      'guide_replan',
      requestId,
    );
    if (!entitlement.allowed) {
      return json({ error: entitlement.message || 'Replan limit reached.', entitlement }, 403);
    }

    const hours =
      typeof input.availableHoursPerDay === 'number' &&
      input.availableHoursPerDay >= 0.5 &&
      input.availableHoursPerDay <= 6
        ? input.availableHoursPerDay
        : undefined;

    const result = await runStudentReplan(
      context.db,
      context.profile.id,
      subjectId,
      context.profile.semester,
      { force: Boolean(input.force), availableHoursPerDay: hours },
    );

    return json({ ...result, entitlement });
  } catch (error) {
    return failure(error);
  }
}
