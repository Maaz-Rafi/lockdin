export function normalizePreferredMode(value) {
  if (value === 'guide' || value === 'classic') return value;
  return null;
}

/**
 * Resolves the student's effective experience mode deterministically on both server and client.
 * Never exposes Guide Mode when globally disabled; keeps legacy users on Classic unless manually switched.
 */
export function resolveStudentMode({ profile, guideSettings }) {
  const globallyEnabled = Boolean(guideSettings?.enabled);
  if (!globallyEnabled) {
    return {
      mode: 'classic',
      globallyEnabled: false,
      reason: 'globally_disabled',
    };
  }

  const saved = normalizePreferredMode(profile?.preferred_mode);
  if (saved) {
    return {
      mode: saved,
      globallyEnabled: true,
      reason: 'manual_preference',
    };
  }

  const createdMs = profile?.created_at ? Date.parse(profile.created_at) : NaN;
  const rolloutMs = guideSettings?.rollout_at ? Date.parse(guideSettings.rollout_at) : NaN;
  if (Number.isFinite(createdMs) && Number.isFinite(rolloutMs) && createdMs >= rolloutMs) {
    return {
      mode: 'guide',
      globallyEnabled: true,
      reason: 'post_rollout_default',
    };
  }

  return {
    mode: 'classic',
    globallyEnabled: true,
    reason: 'legacy_default',
  };
}
