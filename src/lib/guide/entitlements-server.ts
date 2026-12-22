import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { logActivity } from '@/lib/learning/activity-log';
import { evaluateFeatureEntitlement, istDateKey, istMonthKey } from './entitlements.mjs';

export type FeatureGateRow = {
  feature_key: string;
  tier: 'free' | 'premium' | 'launch_pass';
  daily_limit: number | null;
  free_trial_credits: number;
  monthly_free_limit?: number;
  enabled: boolean;
  title: string;
  description: string;
};

const LAUNCH_PASS_COVERED_FEATURES = new Set([
  'guide_home',
  'guide_roadmap',
  'guide_replan',
  'guide_mindmap',
  'guide_mindmap_export',
  'guide_chat',
  'guide_diagnostic',
  'explain_this',
  'concept_notes',
  'likely_questions',
  'quiz_generation',
  'guide_session',
  'sample_paper',
  'last_points',
  'site_assistant',
]);

let cachedLaunchCampaign: {
  enabled: boolean;
  startsAt: string | null;
  expiresAt: string | null;
  fetchedAt: number;
} | null = null;

async function readVerifiedLaunchPassActive(db: SupabaseClient): Promise<{
  active: boolean;
  startsAt: string | null;
  expiresAt: string | null;
}> {
  const now = Date.now();
  if (cachedLaunchCampaign && now - cachedLaunchCampaign.fetchedAt < 60_000) {
    const valid =
      cachedLaunchCampaign.enabled &&
      Boolean(cachedLaunchCampaign.startsAt) &&
      Boolean(cachedLaunchCampaign.expiresAt) &&
      now >= Date.parse(cachedLaunchCampaign.startsAt!) &&
      now < Date.parse(cachedLaunchCampaign.expiresAt!);
    return {
      active: valid,
      startsAt: cachedLaunchCampaign.startsAt,
      expiresAt: cachedLaunchCampaign.expiresAt,
    };
  }
  try {
    const { data } = await db
      .from('membership_campaign')
      .select('enabled, starts_at, expires_at')
      .limit(1)
      .maybeSingle();
    if (data) {
      cachedLaunchCampaign = {
        enabled: Boolean(data.enabled),
        startsAt: data.starts_at ?? null,
        expiresAt: data.expires_at ?? null,
        fetchedAt: now,
      };
      const valid =
        cachedLaunchCampaign.enabled &&
        Boolean(cachedLaunchCampaign.startsAt) &&
        Boolean(cachedLaunchCampaign.expiresAt) &&
        now >= Date.parse(cachedLaunchCampaign.startsAt!) &&
        now < Date.parse(cachedLaunchCampaign.expiresAt!);
      return {
        active: valid,
        startsAt: cachedLaunchCampaign.startsAt,
        expiresAt: cachedLaunchCampaign.expiresAt,
      };
    }
  } catch {
    // Fall through cleanly
  }
  return { active: false, startsAt: null, expiresAt: null };
}

export async function readAllFeatureGates(db: SupabaseClient): Promise<FeatureGateRow[]> {
  const { data, error } = await db
    .from('feature_gates')
    .select('*')
    .order('feature_key');
  if (error) return [];
  return (data ?? []) as FeatureGateRow[];
}

export async function checkEntitlement(
  db: SupabaseClient,
  userId: string,
  featureKey: string,
) {
  const todayIst = istDateKey();
  const monthPrefixIst = istMonthKey();

  const [gateRes, membershipRes, usageRes, aiAvailability, studentProfile] = await Promise.all([
    db
      .from('feature_gates')
      .select('*')
      .eq('feature_key', featureKey)
      .maybeSingle(),
    db.rpc('membership_for_student', { p_student: userId }),
    db
      .from('feature_usage_ledger')
      .select('usage_date_ist, usage_kind')
      .eq('user_id', userId)
      .eq('feature_key', featureKey),
    // 'guide_session' is not listed: with AI off, Lockie still teaches from notes and the question bank.
    ['guide_chat', 'explain_this', 'concept_notes', 'likely_questions', 'quiz_generation'].includes(featureKey)
      ? getStudentAIAvailability(db, userId)
      : Promise.resolve(null),
    db.from('profiles').select('status').eq('id', userId).maybeSingle(),
  ]);

  // Never fail open on authentication or unapproved students
  if (studentProfile.data?.status && studentProfile.data.status !== 'approved') {
    return evaluateFeatureEntitlement({
      gate: { feature_key: featureKey, tier: 'premium', daily_limit: 0, free_trial_credits: 0, enabled: false },
      membership: { approved: false },
      aiPaused: true,
    });
  }

  const aiPaused = Boolean(aiAvailability && !aiAvailability.enabled);

  if (gateRes.error || membershipRes.error) {
    const diagReason = [
      gateRes.error ? `gate_err:${gateRes.error.code ?? 'unknown'}:${gateRes.error.message ?? ''}` : '',
      membershipRes.error ? `membership_err:${membershipRes.error.code ?? 'unknown'}:${membershipRes.error.message ?? ''}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    console.warn('[entitlements] primary check failed', { featureKey, userId, diagReason });
    // Controlled Launch Pass fallback if student is verified approved, AI is not paused, and campaign is active
    const isApproved = studentProfile.data?.status === 'approved';
    const campaign = isApproved && !aiPaused ? await readVerifiedLaunchPassActive(db) : { active: false, startsAt: null, expiresAt: null };
    if (
      isApproved &&
      !aiPaused &&
      campaign.active &&
      LAUNCH_PASS_COVERED_FEATURES.has(featureKey) &&
      (!gateRes.data || gateRes.data.enabled !== false)
    ) {
      await logActivity(db, {
        userId,
        feature: 'guide_mode',
        action: 'entitlement:fallback_warning',
        status: 'failed',
        summary: `ADMIN WARNING: Launch Pass fallback used for ${featureKey}`.slice(0, 120),
        metadata: { featureKey, reason: 'check_rpc_error', diagReason: diagReason.slice(0, 240) },
      });
      return evaluateFeatureEntitlement({
        gate: gateRes.data ?? { feature_key: featureKey, tier: 'launch_pass', daily_limit: null, free_trial_credits: 0, enabled: true },
        membership: {
          approved: true,
          premium: true,
          trial: { startsAt: campaign.startsAt, expiresAt: campaign.expiresAt },
        },
        aiPaused: false,
      });
    }

    return evaluateFeatureEntitlement({
      gate: { feature_key: featureKey, tier: 'premium', daily_limit: 0, free_trial_credits: 0, enabled: false },
      membership: null,
      aiPaused: true,
    });
  }

  const gate = gateRes.data ?? {
    feature_key: featureKey,
    tier: 'free',
    daily_limit: null,
    free_trial_credits: 0,
    enabled: true,
  };

  let dailyUsed = 0;
  let trialUsed = 0;
  let monthlyFreeUsed = 0;
  for (const row of usageRes.data ?? []) {
    if (row.usage_kind === 'free_trial') trialUsed += 1;
    else if (row.usage_kind === 'monthly_free' && String(row.usage_date_ist || '').startsWith(monthPrefixIst)) {
      monthlyFreeUsed += 1;
    } else if (row.usage_date_ist === todayIst) dailyUsed += 1;
  }

  const result = evaluateFeatureEntitlement({
    gate,
    membership: membershipRes.data,
    dailyUsed,
    trialUsed,
    monthlyFreeUsed,
    aiPaused,
  });

  if (aiAvailability && !aiAvailability.enabled) {
    return {
      ...result,
      allowed: false,
      reason: 'ai_paused',
      message: aiAvailability.message || result.message,
      aiCode: aiAvailability.code,
    };
  }
  return result;
}

export async function consumeEntitlement(
  db: SupabaseClient,
  userId: string,
  featureKey: string,
  requestId: string,
) {
  const precheck = await checkEntitlement(db, userId, featureKey);
  if (!precheck.allowed) {
    return { ...precheck, deduplicated: false };
  }

  let rpcData: unknown = null;
  let rpcError: unknown = null;
  try {
    const rpcPromise = db.rpc('consume_feature_entitlement_v2', {
      p_user: userId,
      p_feature: featureKey,
      p_request_id: requestId,
      p_use_trial: Boolean(precheck.useTrialCredit),
      p_use_monthly_free: Boolean(precheck.useMonthlyFree),
      p_daily_limit: precheck.dailyLimit,
      p_trial_limit: precheck.trialCreditsTotal,
      p_monthly_free_limit: precheck.monthlyFreeTotal ?? 0,
      p_usage_date_ist: istDateKey(),
    });
    const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
      setTimeout(() => resolve({ data: null, error: new Error('Entitlement RPC timeout') }), 5000),
    );
    const raced = (await Promise.race([rpcPromise, timeoutPromise])) as {
      data: unknown;
      error: unknown;
    };
    rpcData = raced.data;
    rpcError = raced.error;
    // Graceful compatibility if SQL v2 RPC isn't migrated yet and feature is not monthly_free
    if (rpcError && !precheck.useMonthlyFree && String((rpcError as { message?: string }).message || '').includes('consume_feature_entitlement_v2')) {
      const legacy = await db.rpc('consume_feature_entitlement', {
        p_user: userId,
        p_feature: featureKey,
        p_request_id: requestId,
        p_use_trial: Boolean(precheck.useTrialCredit),
        p_daily_limit: precheck.dailyLimit,
        p_trial_limit: precheck.trialCreditsTotal,
        p_usage_date_ist: istDateKey(),
      });
      rpcData = legacy.data;
      rpcError = legacy.error;
    }
  } catch (err) {
    rpcError = err;
  }

  if (rpcError || !Array.isArray(rpcData) || !rpcData[0]) {
    // Narrow fallback ONLY for verified Launch Pass / Paid accounts when ledger RPC transiently fails
    const campaign = await readVerifiedLaunchPassActive(db);
    const launchPassVerified =
      !precheck.useMonthlyFree &&
      !precheck.useTrialCredit &&
      (precheck.accessSource === 'launch_pass' || precheck.accessSource === 'paid' || campaign.active);

    if (
      launchPassVerified &&
      LAUNCH_PASS_COVERED_FEATURES.has(featureKey) &&
      precheck.reason !== 'feature_disabled' &&
      precheck.reason !== 'ai_paused'
    ) {
      await logActivity(db, {
        userId,
        feature: 'guide_mode',
        action: 'entitlement:fallback',
        status: 'completed',
        summary: `Launch Pass fallback granted for ${featureKey}`.slice(0, 120),
        metadata: { featureKey, reason: rpcError ? 'rpc_error' : 'empty_row' },
      });
      return {
        ...precheck,
        allowed: true,
        reason: 'launch_pass_fallback',
        deduplicated: false,
      };
    }

    await logActivity(db, {
      userId,
      feature: 'guide_mode',
      action: 'entitlement:error',
      status: 'failed',
      summary: `Entitlement check failed cleanly for ${featureKey}`.slice(0, 120),
      metadata: { featureKey },
    });

    return {
      ...precheck,
      allowed: false,
      reason: 'entitlement_unavailable',
      deduplicated: false,
      message: 'Entitlement check could not complete cleanly. Please retry.',
    };
  }

  const row = rpcData[0] as {
    allowed: boolean;
    reason: string;
    usage_kind: string;
    daily_used: number;
    trial_used: number;
    monthly_used?: number;
    deduplicated: boolean;
  };
  const monthlyUsed = Number(row.monthly_used ?? precheck.monthlyFreeUsed ?? 0);

  return {
    ...precheck,
    allowed: row.allowed,
    reason: row.reason,
    dailyUsed: row.daily_used,
    trialCreditsUsed: row.trial_used,
    trialCreditsRemaining: Math.max(0, precheck.trialCreditsTotal - row.trial_used),
    monthlyFreeUsed: monthlyUsed,
    monthlyFreeRemaining: Math.max(0, (precheck.monthlyFreeTotal ?? 0) - monthlyUsed),
    deduplicated: row.deduplicated,
  };
}

export async function refundEntitlement(
  db: SupabaseClient,
  userId: string,
  featureKey: string,
  requestId: string,
): Promise<boolean> {
  try {
    const { data, error } = await db.rpc('refund_feature_entitlement', {
      p_user: userId,
      p_feature: featureKey,
      p_request_id: requestId,
    });
    return !error && Boolean(data);
  } catch {
    return false;
  }
}
