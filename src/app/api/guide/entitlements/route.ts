import { failure, json } from '@/lib/learning/server';
import { guideContext } from '@/lib/guide/server';
import { checkEntitlement, readAllFeatureGates } from '@/lib/guide/entitlements-server';

export async function GET() {
  try {
    const context = await guideContext();
    const gates = await readAllFeatureGates(context.db);

    const evaluated = await Promise.all(
      gates.map(async (gate) => ({
        featureKey: gate.feature_key,
        title: gate.title,
        description: gate.description,
        ...(await checkEntitlement(context.db, context.profile.id, gate.feature_key)),
      })),
    );

    return json({
      guideEnabled: context.guideSettings.enabled,
      mode: context.modeState.mode,
      features: evaluated,
    });
  } catch (error) {
    return failure(error);
  }
}
