import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { evaluateFeatureEntitlement, istDateKey } from './entitlements.mjs';

export type FeatureGateRow = {
  feature_key: string;
  tier: 'free' | 'premium' | 'launch_pass';
  daily_limit: number | null;
  free_trial_credits: number;
  enabled: boolean;
  title: string;
  description: string;
};

export async function readAllFeatureGates(db: SupabaseClient): Promise<FeatureGateRow[]> {
  const { data, error } = await db
    .from('feature_gates')
    .select('feature_key, tier, daily_limit, free_trial_credits, enabled, title, description')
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

  const [gateRes, membershipRes, usageRes, aiAvailability] = await Promise.all([
    db
      .from('feature_gates')
      .select('feature_key, tier, daily_limit, free_trial_credits, enabled, title, description')
      .eq('feature_key', featureKey)
      .maybeSingle(),
    db.rpc('membership_for_student', { p_student: userId }),
    db
      .from('feature_usage_ledger')
      .select('usage_date_ist, usage_kind')
      .eq('user_id', userId)
      .eq('feature_key', featureKey),
    featureKey === 'guide_chat' ? getStudentAIAvailability(db, userId) : Promise.resolve(null),
  ]);

  if (gateRes.error || membershipRes.error) {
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
  for (const row of usageRes.data ?? []) {
    if (row.usage_kind === 'free_trial') trialUsed += 1;
    else if (row.usage_date_ist === todayIst) dailyUsed += 1;
  }

  const aiPaused = Boolean(aiAvailability && !aiAvailability.enabled);
  const result = evaluateFeatureEntitlement({
    gate,
    membership: membershipRes.data,
    dailyUsed,
    trialUsed,
    aiPaused,
  });

  if (aiAvailability && !aiAvailability.enabled && featureKey === 'guide_chat') {
    return {
      ...result,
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

  const { data, error } = await db.rpc('consume_feature_entitlement', {
    p_user: userId,
    p_feature: featureKey,
    p_request_id: requestId,
    p_use_trial: precheck.useTrialCredit,
    p_daily_limit: precheck.dailyLimit,
    p_trial_limit: precheck.trialCreditsTotal,
    p_usage_date_ist: istDateKey(),
  });

  if (error || !Array.isArray(data) || !data[0]) {
    return {
      ...precheck,
      allowed: false,
      reason: 'entitlement_unavailable',
      deduplicated: false,
      message: 'Entitlement check could not complete cleanly. Please retry.',
    };
  }

  const row = data[0] as {
    allowed: boolean;
    reason: string;
    usage_kind: string;
    daily_used: number;
    trial_used: number;
    deduplicated: boolean;
  };

  return {
    ...precheck,
    allowed: row.allowed,
    reason: row.reason,
    dailyUsed: row.daily_used,
    trialCreditsUsed: row.trial_used,
    trialCreditsRemaining: Math.max(0, precheck.trialCreditsTotal - row.trial_used),
    deduplicated: row.deduplicated,
  };
}
