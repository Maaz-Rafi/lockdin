import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const { data, error } = await db
      .from('guide_session_settings')
      .select('*')
      .eq('singleton', true)
      .maybeSingle();
    if (error) throw new LearningError(503, 'Session settings unavailable.');
    return json({ settings: data });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 4096)) as Record<string, unknown>;

    const patch: Record<string, unknown> = {
      singleton: true,
      updated_by: actor,
      updated_at: new Date().toISOString(),
    };

    if (typeof input.mastery_threshold === 'number') {
      patch.mastery_threshold = Math.max(50, Math.min(100, Math.round(input.mastery_threshold)));
    }
    if (typeof input.daily_free_limit === 'number') {
      patch.daily_free_limit = Math.max(0, Math.min(20, Math.round(input.daily_free_limit)));
    }
    if (typeof input.break_interval_minutes === 'number') {
      patch.break_interval_minutes = Math.max(10, Math.min(90, Math.round(input.break_interval_minutes)));
    }
    if (typeof input.retention_days === 'number') {
      patch.retention_days = Math.max(7, Math.min(365, Math.round(input.retention_days)));
    }
    if (typeof input.hint_ladder_enabled === 'boolean') patch.hint_ladder_enabled = input.hint_ladder_enabled;
    if (typeof input.hinglish_default === 'boolean') patch.hinglish_default = input.hinglish_default;
    if (typeof input.kill_switch_sessions === 'boolean') patch.kill_switch_sessions = input.kill_switch_sessions;
    if (typeof input.kill_switch_sample_papers === 'boolean') {
      patch.kill_switch_sample_papers = input.kill_switch_sample_papers;
    }
    if (typeof input.kill_switch_share_cards === 'boolean') {
      patch.kill_switch_share_cards = input.kill_switch_share_cards;
    }

    const { data, error } = await db
      .from('guide_session_settings')
      .upsert(patch, { onConflict: 'singleton' })
      .select('*')
      .single();

    if (error || !data) throw new LearningError(500, 'Could not save session settings.');

    await audit(db, actor, 'guide:session_settings_update', 'guide_session_settings', 'singleton');
    return json({ settings: data });
  } catch (error) {
    return failure(error);
  }
}
