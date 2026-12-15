import { randomUUID } from 'node:crypto';
import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { checkEntitlement, consumeEntitlement } from '@/lib/guide/entitlements-server';
import { logActivity } from '@/lib/learning/activity-log';

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const input = await body(request, 1024);
    const featureKey = typeof input.featureKey === 'string' ? input.featureKey.trim() : '';
    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();

    if (!featureKey) throw new LearningError(400, 'featureKey is required.');

    const precheck = await checkEntitlement(context.db, context.profile.id, featureKey);
    if (!precheck.allowed) {
      throw new LearningError(
        403,
        precheck.reason || 'Upgrade to LOCKD+ or use a free trial credit to unlock this feature.',
        'SUBSCRIPTION_REQUIRED',
      );
    }

    const result = await consumeEntitlement(context.db, context.profile.id, featureKey, requestId);

    const usageKind = result.useTrialCredit ? 'trial_credit' : 'standard';

    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'guide:entitlement_consume',
      status: 'completed',
      summary: `Used ${featureKey} (${usageKind})`.slice(0, 120),
      correlationId: `guide:entitlement:${requestId}`,
      metadata: { featureKey, usageKind },
    });

    return json(result);
  } catch (error) {
    return failure(error);
  }
}
