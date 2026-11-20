export const FREE_LAUNCH_PRESETS = [7, 14, 30, 60];
export const FREE_LAUNCH_MAX_DAYS = 365;
const DAY_MS = 86_400_000;

export function freeLaunchExpiry(startsAt, durationDays) {
  const start = typeof startsAt === 'string' ? Date.parse(startsAt) : NaN;
  if (!Number.isFinite(start) || !Number.isInteger(durationDays) || durationDays < 1 || durationDays > FREE_LAUNCH_MAX_DAYS) {
    return null;
  }
  // India has no daylight-saving transitions; adding calendar days in IST is
  // therefore exactly durationDays * 24 hours in UTC as well.
  return new Date(start + durationDays * DAY_MS).toISOString();
}

export function freeLaunchStatus(campaign, now = Date.now()) {
  if (!campaign?.enabled) return 'Disabled';
  const starts = Date.parse(campaign.starts_at ?? '');
  const expires = Date.parse(campaign.expires_at ?? '');
  if (!Number.isFinite(starts) || !Number.isFinite(expires) || expires <= starts) return 'Disabled';
  if (now < starts) return 'Scheduled';
  if (now < expires) return 'Active';
  return 'Expired';
}

export function validateFreeLaunchInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const { title, description, startsAt, durationDays, enabled } = input;
  if (typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
      typeof description !== 'string' || description.length > 300 ||
      typeof enabled !== 'boolean' || !Number.isSafeInteger(durationDays) ||
      durationDays < 1 || durationDays > FREE_LAUNCH_MAX_DAYS) return null;
  const starts = startsAt === null || startsAt === '' ? null : startsAt;
  if (starts !== null && (typeof starts !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(starts) ||
      !Number.isFinite(Date.parse(starts)))) return null;
  if (enabled && !starts) return null;
  return { title: title.trim(), description: description.trim(), startsAt: starts, durationDays, enabled };
}
