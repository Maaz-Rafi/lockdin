import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const { data, error } = await db
      .from('feature_gates')
      .select('*')
      .order('feature_key');
    if (error) throw new LearningError(503, 'Feature gates unavailable.');
    return json({ gates: data ?? [] });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 4096)) as Record<string, unknown>;

    const featureKey = typeof input.feature_key === 'string' ? input.feature_key.trim() : '';
    if (!/^[a-z0-9_]{2,64}$/.test(featureKey)) {
      throw new LearningError(400, 'Invalid feature key.');
    }

    const tier =
      input.tier === 'free' || input.tier === 'premium' || input.tier === 'launch_pass'
        ? input.tier
        : 'free';
    const dailyLimit =
      input.daily_limit === null || input.daily_limit === ''
        ? null
        : Math.max(0, Number(input.daily_limit));
    const freeTrialCredits = Math.max(0, Math.round(Number(input.free_trial_credits ?? 0)));
    const monthlyFreeLimit = Math.max(0, Math.round(Number(input.monthly_free_limit ?? 0)));
    const enabled = Boolean(input.enabled);
    const title = typeof input.title === 'string' ? input.title.trim().slice(0, 80) : featureKey;
    const description =
      typeof input.description === 'string' ? input.description.trim().slice(0, 240) : '';

    const { data, error } = await db
      .from('feature_gates')
      .upsert(
        {
          feature_key: featureKey,
          tier,
          daily_limit: Number.isFinite(dailyLimit as number) ? dailyLimit : null,
          free_trial_credits: Number.isFinite(freeTrialCredits) ? freeTrialCredits : 0,
          monthly_free_limit: Number.isFinite(monthlyFreeLimit) ? monthlyFreeLimit : 0,
          enabled,
          title,
          description,
          updated_at: new Date().toISOString(),
          updated_by: actor,
        },
        { onConflict: 'feature_key' },
      )
      .select('*')
      .single();

    if (error) throw new LearningError(503, 'Could not update feature gate.');
    await audit(db, actor, 'guide:feature_gate_update', 'feature_gates', featureKey);
    return json({ gate: data });
  } catch (error) {
    return failure(error);
  }
}
