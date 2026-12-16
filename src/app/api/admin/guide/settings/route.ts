import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const [{ data, error }, { data: chips }] = await Promise.all([
      db
        .from('guide_settings')
        .select('enabled, rollout_at, motion_default, web_search_enabled, updated_at, updated_by')
        .eq('singleton', true)
        .maybeSingle(),
      db
        .from('lockie_contextual_chips')
        .select('id, route_prefix, label, prompt_template, sort_order, enabled')
        .order('route_prefix', { ascending: true })
        .order('sort_order', { ascending: true }),
    ]);
    if (error) throw new LearningError(503, 'Guide settings unavailable.');
    return json({ settings: data, chips: chips ?? [] });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 4096)) as Record<string, unknown>;

    if (input.chipAction === 'create') {
      const routePrefix = String(input.route_prefix ?? '/').trim() || '/';
      const label = String(input.label ?? '').trim();
      const promptTemplate = String(input.prompt_template ?? '').trim();
      if (label.length < 2 || promptTemplate.length < 2) {
        throw new LearningError(400, 'Enter chip label and prompt text.');
      }
      const { data: chip, error } = await db
        .from('lockie_contextual_chips')
        .insert({
          route_prefix: routePrefix,
          label,
          prompt_template: promptTemplate,
          sort_order: Number(input.sort_order ?? 10),
          enabled: true,
        })
        .select('*')
        .single();
      if (error) throw new LearningError(400, 'Could not create quick chip.');
      return json({ chip });
    }

    if (input.chipAction === 'toggle' && typeof input.chipId === 'string') {
      const { data: chip, error } = await db
        .from('lockie_contextual_chips')
        .update({ enabled: Boolean(input.enabled) })
        .eq('id', input.chipId)
        .select('*')
        .single();
      if (error) throw new LearningError(400, 'Could not toggle chip.');
      return json({ chip });
    }

    if (input.chipAction === 'delete' && typeof input.chipId === 'string') {
      await db.from('lockie_contextual_chips').delete().eq('id', input.chipId);
      return json({ deleted: true });
    }

    const enabled = typeof input.enabled === 'boolean' ? input.enabled : undefined;
    const webSearchEnabled =
      typeof input.web_search_enabled === 'boolean' ? input.web_search_enabled : undefined;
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
    if (webSearchEnabled !== undefined) patch.web_search_enabled = webSearchEnabled;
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
