export function istDateKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

/**
 * Evaluates feature access strictly from authoritative server membership & gate records.
 * Never hard-codes Launch Pass expiry; relies on server-computed `membership.trial`.
 */
export function evaluateFeatureEntitlement({
  gate,
  membership,
  dailyUsed = 0,
  trialUsed = 0,
  aiPaused = false,
  now = new Date(),
}) {
  if (!gate || gate.enabled === false) {
    return {
      allowed: false,
      reason: 'feature_disabled',
      useTrialCredit: false,
      tier: gate?.tier ?? 'free',
      accessSource: null,
      dailyLimit: gate?.daily_limit ?? null,
      dailyUsed,
      trialCreditsTotal: gate?.free_trial_credits ?? 0,
      trialCreditsUsed: trialUsed,
      trialCreditsRemaining: 0,
      requiresUpgrade: false,
      message: 'This feature is temporarily disabled by administrators.',
    };
  }

  if (gate.feature_key === 'guide_chat' && aiPaused) {
    return {
      allowed: false,
      reason: 'ai_paused',
      useTrialCredit: false,
      tier: gate.tier,
      accessSource: null,
      dailyLimit: gate.daily_limit ?? null,
      dailyUsed,
      trialCreditsTotal: gate.free_trial_credits ?? 0,
      trialCreditsUsed: trialUsed,
      trialCreditsRemaining: Math.max(0, (gate.free_trial_credits ?? 0) - trialUsed),
      requiresUpgrade: false,
      message: 'AI tutor responses are temporarily paused. Your study roadmap and notes remain available.',
    };
  }

  const nowMs = now.getTime();
  const hasPaid =
    Boolean(membership?.paidUntil && Date.parse(membership.paidUntil) > nowMs) ||
    Boolean(membership?.grantUntil && Date.parse(membership.grantUntil) > nowMs);
  const hasLaunchPass = Boolean(
    membership?.trial &&
      membership.trial.expiresAt &&
      Date.parse(membership.trial.expiresAt) > nowMs,
  );
  const hasPremiumOrLaunch = Boolean(membership?.premium) || hasPaid || hasLaunchPass;

  let tierSatisfied = false;
  let accessSource = null;
  if (gate.tier === 'free') {
    tierSatisfied = Boolean(membership?.approved ?? true);
    accessSource = 'free';
  } else if (gate.tier === 'launch_pass') {
    tierSatisfied = hasLaunchPass || hasPaid;
    accessSource = hasLaunchPass ? 'launch_pass' : hasPaid ? 'paid' : null;
  } else if (gate.tier === 'premium') {
    tierSatisfied = hasPremiumOrLaunch;
    accessSource = hasPaid ? 'paid' : hasLaunchPass ? 'launch_pass' : null;
  }

  const trialTotal = Math.max(0, Number(gate.free_trial_credits ?? 0));
  const trialRemaining = Math.max(0, trialTotal - trialUsed);
  const dailyLimit =
    gate.daily_limit === null || gate.daily_limit === undefined
      ? null
      : Math.max(0, Number(gate.daily_limit));

  if (!tierSatisfied) {
    if (trialRemaining > 0) {
      if (dailyLimit !== null && dailyUsed >= dailyLimit) {
        return {
          allowed: false,
          reason: 'daily_limit_reached',
          useTrialCredit: false,
          tier: gate.tier,
          accessSource: 'free_trial',
          dailyLimit,
          dailyUsed,
          trialCreditsTotal: trialTotal,
          trialCreditsUsed: trialUsed,
          trialCreditsRemaining: trialRemaining,
          requiresUpgrade: true,
          message: 'Daily limit reached. Upgrade to LOCKD+ to unlock higher daily access.',
        };
      }
      return {
        allowed: true,
        reason: 'free_trial_credit',
        useTrialCredit: true,
        tier: gate.tier,
        accessSource: 'free_trial',
        dailyLimit,
        dailyUsed,
        trialCreditsTotal: trialTotal,
        trialCreditsUsed: trialUsed,
        trialCreditsRemaining: trialRemaining,
        requiresUpgrade: false,
        message: null,
      };
    }

    return {
      allowed: false,
      reason: gate.tier === 'launch_pass' ? 'launch_pass_required' : 'upgrade_required',
      useTrialCredit: false,
      tier: gate.tier,
      accessSource: null,
      dailyLimit,
      dailyUsed,
      trialCreditsTotal: trialTotal,
      trialCreditsUsed: trialUsed,
      trialCreditsRemaining: 0,
      requiresUpgrade: true,
      message:
        gate.tier === 'launch_pass'
          ? 'This feature requires an active Launch Pass.'
          : 'This feature is included with LOCKD+ Membership.',
    };
  }

  if (dailyLimit !== null && dailyUsed >= dailyLimit) {
    return {
      allowed: false,
      reason: 'daily_limit_reached',
      useTrialCredit: false,
      tier: gate.tier,
      accessSource,
      dailyLimit,
      dailyUsed,
      trialCreditsTotal: trialTotal,
      trialCreditsUsed: trialUsed,
      trialCreditsRemaining: trialRemaining,
      requiresUpgrade: gate.tier === 'free' && !hasPremiumOrLaunch,
      message: `Daily limit (${dailyLimit}) reached for today. Check back tomorrow.`,
    };
  }

  return {
    allowed: true,
    reason: 'allowed',
    useTrialCredit: false,
    tier: gate.tier,
    accessSource,
    dailyLimit,
    dailyUsed,
    trialCreditsTotal: trialTotal,
    trialCreditsUsed: trialUsed,
    trialCreditsRemaining: trialRemaining,
    requiresUpgrade: false,
    message: null,
  };
}
