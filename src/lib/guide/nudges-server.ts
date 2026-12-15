import 'server-only';
import { logActivity } from '@/lib/learning/activity-log';
import { LearningError, type StudentContext } from '@/lib/learning/server';
import { istDateKey } from './entitlements.mjs';
import { currentIstHour, evaluateNudgeDeliveryEligibility } from './nudges.mjs';

export async function getNudgePreferences(context: StudentContext) {
  const { data } = await context.db
    .from('guide_notification_preferences')
    .select('*')
    .eq('user_id', context.profile.id)
    .maybeSingle();

  return (
    data ?? {
      user_id: context.profile.id,
      opted_in: false,
      in_app_enabled: true,
      browser_push_enabled: false,
      quiet_start_ist: 22,
      quiet_end_ist: 7,
      timezone: 'Asia/Kolkata',
    }
  );
}

export async function updateNudgePreferences(
  context: StudentContext,
  patch: Record<string, unknown>,
) {
  const current = await getNudgePreferences(context);
  const optedIn = typeof patch.opted_in === 'boolean' ? patch.opted_in : Boolean(current.opted_in);
  const inAppEnabled =
    typeof patch.in_app_enabled === 'boolean'
      ? patch.in_app_enabled
      : Boolean(current.in_app_enabled);
  const browserPushEnabled =
    typeof patch.browser_push_enabled === 'boolean'
      ? patch.browser_push_enabled
      : Boolean(current.browser_push_enabled);
  const quietStartIst =
    typeof patch.quiet_start_ist === 'number' && Number.isInteger(patch.quiet_start_ist)
      ? Math.max(0, Math.min(23, patch.quiet_start_ist))
      : Number(current.quiet_start_ist ?? 22);
  const quietEndIst =
    typeof patch.quiet_end_ist === 'number' && Number.isInteger(patch.quiet_end_ist)
      ? Math.max(0, Math.min(23, patch.quiet_end_ist))
      : Number(current.quiet_end_ist ?? 7);

  const { data, error } = await context.db
    .from('guide_notification_preferences')
    .upsert(
      {
        user_id: context.profile.id,
        opted_in: optedIn,
        in_app_enabled: inAppEnabled,
        browser_push_enabled: browserPushEnabled,
        quiet_start_ist: quietStartIst,
        quiet_end_ist: quietEndIst,
        timezone: 'Asia/Kolkata',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )
    .select('*')
    .single();

  if (error) throw error;

  await logActivity(context.db, {
    userId: context.profile.id,
    feature: 'guide_mode',
    action: optedIn ? 'guide:nudges_opt_in' : 'guide:nudges_opt_out',
    status: 'completed',
    summary: optedIn ? 'Enabled study nudges' : 'Paused study nudges',
    metadata: { optedIn, inAppEnabled },
  });

  return data;
}

export async function listEligibleInAppNudges(context: StudentContext) {
  const prefs = await getNudgePreferences(context);
  const todayIst = istDateKey();

  const { data: liveExams } = await context.db
    .from('exam_events')
    .select('id')
    .eq('start_date', todayIst)
    .limit(1);

  const eligibility = evaluateNudgeDeliveryEligibility({
    optedIn: Boolean(prefs.opted_in),
    inAppEnabled: Boolean(prefs.in_app_enabled),
    liveExamActive: Boolean(liveExams?.length),
    hourIst: currentIstHour(),
    quietStartIst: Number(prefs.quiet_start_ist ?? 22),
    quietEndIst: Number(prefs.quiet_end_ist ?? 7),
  });

  if (!eligibility.allowed) {
    return { preferences: prefs, eligibility, nudges: [] };
  }

  const [{ count: dueMistakes }, { data: pendingMissions }] = await Promise.all([
    context.db
      .from('mistake_items')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', context.profile.id)
      .eq('status', 'due'),
    context.db
      .from('plan_items')
      .select('id, title')
      .eq('scheduled_date', todayIst)
      .neq('status', 'completed')
      .limit(2),
  ]);

  const candidates: Array<{
    nudge_key: string;
    nudge_type: 'plan_reminder' | 'mistakes_due';
    title: string;
    body: string;
    action_href: string;
  }> = [];

  if ((dueMistakes ?? 0) > 0) {
    candidates.push({
      nudge_key: 'mistakes_due_today',
      nudge_type: 'mistakes_due',
      title: `${dueMistakes} mistake${dueMistakes === 1 ? '' : 's'} due for review`,
      body: 'A quick 5-minute review now locks these concepts in.',
      action_href: '/guide#mistakes',
    });
  } else if (pendingMissions?.length) {
    candidates.push({
      nudge_key: 'plan_mission_today',
      nudge_type: 'plan_reminder',
      title: 'Planned study session ready',
      body: `You planned "${pendingMissions[0].title}" today. Want to do a 15-minute session?`,
      action_href: '/guide',
    });
  }

  for (const c of candidates) {
    await context.db.from('guide_nudge_deliveries').upsert(
      {
        user_id: context.profile.id,
        nudge_key: c.nudge_key,
        delivery_date_ist: todayIst,
        nudge_type: c.nudge_type,
        title: c.title,
        body: c.body,
        action_href: c.action_href,
        status: 'shown',
      },
      { onConflict: 'user_id,nudge_key,delivery_date_ist', ignoreDuplicates: true },
    );
  }

  const nowIso = new Date().toISOString();
  const { data: active } = await context.db
    .from('guide_nudge_deliveries')
    .select('*')
    .eq('user_id', context.profile.id)
    .eq('delivery_date_ist', todayIst)
    .in('status', ['pending', 'shown', 'snoozed'])
    .or(`snooze_until.is.null,snooze_until.lte.${nowIso}`)
    .limit(3);

  return { preferences: prefs, eligibility, nudges: active ?? [] };
}

export async function snoozeOrDismissNudge(
  context: StudentContext,
  deliveryId: string,
  action: 'dismiss' | 'snooze',
  snoozeHours = 3,
) {
  const snoozeUntil =
    action === 'snooze'
      ? new Date(Date.now() + Math.max(1, Math.min(12, snoozeHours)) * 3600000).toISOString()
      : null;

  const { data, error } = await context.db
    .from('guide_nudge_deliveries')
    .update({
      status: action === 'dismiss' ? 'dismissed' : 'snoozed',
      snooze_until: snoozeUntil,
      updated_at: new Date().toISOString(),
    })
    .eq('id', deliveryId)
    .eq('user_id', context.profile.id)
    .select('*')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new LearningError(404, 'Study reminder not found.');

  await logActivity(context.db, {
    userId: context.profile.id,
    feature: 'guide_mode',
    action: action === 'dismiss' ? 'guide:nudge_dismiss' : 'guide:nudge_snooze',
    status: 'completed',
    summary: action === 'dismiss' ? 'Dismissed study reminder' : 'Snoozed study reminder',
    metadata: { deliveryId },
  });

  return data;
}
