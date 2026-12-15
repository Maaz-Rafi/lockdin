import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const { data, error } = await db
      .from('guide_settings')
      .select('enabled, rollout_at, motion_default, updated_at, updated_by')
      .eq('singleton', true)
      .maybeSingle();
    if (error) throw new LearningError(503, 'Guide settings unavailable.');
    return json({ settings: data });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 2048)) as Record<string, unknown>;

    const enabled = typeof input.enabled === 'boolean' ? input.enabled : undefined;
    const motion =
      input.motion_default === 'full' || input.motion_default === 'reduced' || input.motion_default === 'off'
        ? input.motion_default
        : undefined;
    const rolloutAt =
      typeof input.rollout_at === 'string' && Number.isFinite(Date.parse(input.rollout_at))
        ? new Date(input.rollout_at).toISOString()
        : undefined;

    const patch: Record<string, unknown> = {
      singleton: true,
      updated_at: new Date().toISOString(),
      updated_by: actor,
    };
    if (enabled !== undefined) patch.enabled = enabled;
    if (motion !== undefined) patch.motion_default = motion;
    if (rolloutAt !== undefined) patch.rollout_at = rolloutAt;

    const { data, error } = await db
      .from('guide_settings')
      .upsert(patch, { onConflict: 'singleton' })
      .select('*')
      .single();
    if (error) throw new LearningError(503, 'Could not update Guide settings.');

    await audit(db, actor, 'guide:settings_update', 'guide_settings', 'singleton');
    return json({ settings: data });
  } catch (error) {
    return failure(error);
  }
}
