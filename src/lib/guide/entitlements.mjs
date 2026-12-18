export function istDateKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

export function istMonthKey(now = new Date()) {
  return istDateKey(now).slice(0, 7);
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
  monthlyFreeUsed = 0,
  aiPaused = false,
  now = new Date(),
}) {
  const monthlyFreeTotal = Math.max(0, Number(gate?.monthly_free_limit ?? 0));
  const monthlyFreeRemaining = Math.max(0, monthlyFreeTotal - monthlyFreeUsed);

  if (!gate || gate.enabled === false) {
    return {
      allowed: false,
      reason: 'feature_disabled',
      useTrialCredit: false,
      useMonthlyFree: false,
      tier: gate?.tier ?? 'free',
      accessSource: null,
      dailyLimit: gate?.daily_limit ?? null,
      dailyUsed,
      trialCreditsTotal: gate?.free_trial_credits ?? 0,
      trialCreditsUsed: trialUsed,
      trialCreditsRemaining: 0,
      monthlyFreeTotal,
      monthlyFreeUsed,
      monthlyFreeRemaining: 0,
      requiresUpgrade: false,
      message: 'This feature is temporarily disabled by administrators.',
    };
  }

  if (gate.feature_key === 'guide_chat' && aiPaused) {
    return {
      allowed: false,
      reason: 'ai_paused',
      useTrialCredit: false,
      useMonthlyFree: false,
      tier: gate.tier,
      accessSource: null,
      dailyLimit: gate.daily_limit ?? null,
      dailyUsed,
      trialCreditsTotal: gate.free_trial_credits ?? 0,
      trialCreditsUsed: trialUsed,
      trialCreditsRemaining: Math.max(0, (gate.free_trial_credits ?? 0) - trialUsed),
      monthlyFreeTotal,
      monthlyFreeUsed,
      monthlyFreeRemaining,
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
    if (monthlyFreeTotal > 0 && monthlyFreeRemaining > 0) {
      return {
        allowed: true,
        reason: 'monthly_free_credit',
        useTrialCredit: false,
        useMonthlyFree: true,
        tier: gate.tier,
        accessSource: 'monthly_free',
        dailyLimit,
        dailyUsed,
        trialCreditsTotal: trialTotal,
        trialCreditsUsed: trialUsed,
        trialCreditsRemaining: trialRemaining,
        monthlyFreeTotal,
        monthlyFreeUsed,
        monthlyFreeRemaining,
        requiresUpgrade: false,
        message: null,
      };
    }

    if (monthlyFreeTotal === 0 && trialRemaining > 0) {
      if (dailyLimit !== null && dailyUsed >= dailyLimit) {
        return {
          allowed: false,
          reason: 'daily_limit_reached',
          useTrialCredit: false,
          useMonthlyFree: false,
          tier: gate.tier,
          accessSource: 'free_trial',
          dailyLimit,
          dailyUsed,
          trialCreditsTotal: trialTotal,
          trialCreditsUsed: trialUsed,
          trialCreditsRemaining: trialRemaining,
          monthlyFreeTotal,
          monthlyFreeUsed,
          monthlyFreeRemaining,
          requiresUpgrade: true,
          message: 'Daily limit reached. Upgrade to LOCKD+ to unlock higher daily access.',
        };
      }
      return {
        allowed: true,
        reason: 'free_trial_credit',
        useTrialCredit: true,
        useMonthlyFree: false,
        tier: gate.tier,
        accessSource: 'free_trial',
        dailyLimit,
        dailyUsed,
        trialCreditsTotal: trialTotal,
        trialCreditsUsed: trialUsed,
        trialCreditsRemaining: trialRemaining,
        monthlyFreeTotal,
        monthlyFreeUsed,
        monthlyFreeRemaining,
        requiresUpgrade: false,
        message: null,
      };
    }

    return {
      allowed: false,
      reason: monthlyFreeTotal > 0
        ? 'monthly_free_exhausted'
        : gate.tier === 'launch_pass'
          ? 'launch_pass_required'
          : 'upgrade_required',
      useTrialCredit: false,
      useMonthlyFree: false,
      tier: gate.tier,
      accessSource: null,
      dailyLimit,
      dailyUsed,
      trialCreditsTotal: trialTotal,
      trialCreditsUsed: trialUsed,
      trialCreditsRemaining: 0,
      monthlyFreeTotal,
      monthlyFreeUsed,
      monthlyFreeRemaining: 0,
      requiresUpgrade: true,
      message:
        monthlyFreeTotal > 0
          ? `You’ve used your ${monthlyFreeTotal} free document explanation${monthlyFreeTotal === 1 ? '' : 's'} for this month. Upgrade to LOCKD+ for full access.`
          : gate.tier === 'launch_pass'
            ? 'This feature requires an active Launch Pass.'
            : 'This feature is included with LOCKD+ Membership.',
    };
  }

  if (dailyLimit !== null && dailyUsed >= dailyLimit) {
    return {
      allowed: false,
      reason: 'daily_limit_reached',
      useTrialCredit: false,
      useMonthlyFree: false,
      tier: gate.tier,
      accessSource,
      dailyLimit,
      dailyUsed,
      trialCreditsTotal: trialTotal,
      trialCreditsUsed: trialUsed,
      trialCreditsRemaining: trialRemaining,
      monthlyFreeTotal,
      monthlyFreeUsed,
      monthlyFreeRemaining,
      requiresUpgrade: gate.tier === 'free' && !hasPremiumOrLaunch,
      message: `Daily limit (${dailyLimit}) reached for today. Check back tomorrow.`,
    };
  }

  return {
    allowed: true,
    reason: 'allowed',
    useTrialCredit: false,
    useMonthlyFree: false,
    tier: gate.tier,
    accessSource,
    dailyLimit,
    dailyUsed,
    trialCreditsTotal: trialTotal,
    trialCreditsUsed: trialUsed,
    trialCreditsRemaining: trialRemaining,
    monthlyFreeTotal,
    monthlyFreeUsed,
    monthlyFreeRemaining,
    requiresUpgrade: false,
    message: null,
  };
}
