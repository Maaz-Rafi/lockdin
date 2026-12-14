import { createHmac } from 'node:crypto';

export const PRESENCE_CHANNEL_TOPIC = 'presence:students';
export const PRESENCE_PRIVACY_THRESHOLD = 5;
export const PRESENCE_STALE_MS = 120_000;
export const PRESENCE_HEARTBEAT_MS = 45_000;

export function isTestAccountEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized.endsWith('@example.com') ||
    normalized.endsWith('@test.local') ||
    normalized.startsWith('test+') ||
    normalized.includes('.test@')
  );
}

export function isEligiblePresenceAccount(profile) {
  if (!profile || profile.status !== 'approved') {
    return { eligible: false, reason: 'unapproved' };
  }
  if (profile.role !== 'student') {
    return { eligible: false, reason: 'non_student' };
  }
  if (isTestAccountEmail(profile.email)) {
    return { eligible: false, reason: 'test_account' };
  }
  return { eligible: true };
}

export function deriveOpaquePresenceKey(userId, secret) {
  const keySecret = String(secret || '').trim();
  if (!keySecret) {
    throw new Error('Presence key derivation requires a server secret.');
  }
  return createHmac('sha256', keySecret)
    .update(`lockdin:presence:v1:${String(userId)}`)
    .digest('hex')
    .slice(0, 32);
}

export function countActivePresenceKeys(presenceState, nowMs = Date.now()) {
  if (!presenceState || typeof presenceState !== 'object') return 0;
  let count = 0;
  for (const metas of Object.values(presenceState)) {
    if (!Array.isArray(metas) || metas.length === 0) continue;
    const hasFreshVisibleTab = metas.some(
      (meta) =>
        meta &&
        typeof meta === 'object' &&
        meta.active === true &&
        typeof meta.ts === 'number' &&
        Number.isFinite(meta.ts) &&
        meta.ts <= nowMs + 30_000 &&
        nowMs - meta.ts <= PRESENCE_STALE_MS,
    );
    if (hasFreshVisibleTab) count += 1;
  }
  return count;
}

/**
 * Formats student presence banner respecting the < 5 privacy threshold.
 * @param {number} count
 * @param {number | null | undefined} [nextExamDays]
 */
export function formatPresenceBanner(count, nextExamDays = null) {
  const normalized = typeof count === 'number' && Number.isFinite(count) && count >= 0
    ? Math.floor(count)
    : 0;
  if (normalized < PRESENCE_PRIVACY_THRESHOLD) {
    return 'Be among the first today';
  }
  const base = `${normalized} students using LOCKD.IN now`;
  if (typeof nextExamDays === 'number' && Number.isInteger(nextExamDays) && nextExamDays >= 0) {
    if (nextExamDays === 0) return `Exam today · ${base}`;
    return `Exam in ${nextExamDays} ${nextExamDays === 1 ? 'day' : 'days'} · ${base}`;
  }
  return base;
}

function toIstHourKey(date) {
  const istMs = date.getTime() + 19_800_000;
  const shifted = new Date(istMs);
  shifted.setUTCMinutes(0, 0, 0);
  return new Date(shifted.getTime() - 19_800_000).toISOString();
}

function toIstDateKey(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date);
}

export function summarizePresenceSnapshots(snapshots, now = new Date()) {
  const todayIst = toIstDateKey(now);
  const currentHourStart = new Date(toIstHourKey(now));
  const startMs = currentHourStart.getTime() - (7 * 24 - 1) * 3_600_000;
  const buckets = new Map();

  for (let offset = 0; offset < 7 * 24; offset += 1) {
    const slotDate = new Date(startMs + offset * 3_600_000);
    const key = slotDate.toISOString();
    buckets.set(key, {
      hourStartIso: key,
      istLabel:
        new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(slotDate) + ' IST',
      samples: 0,
      peakCount: 0,
      sumCount: 0,
    });
  }

  let peakToday = 0;
  let latestCount = 0;
  let latestAt = null;
  let totalSnapshots = 0;

  for (const row of Array.isArray(snapshots) ? snapshots : []) {
    const parsed = new Date(row.snapshot_at);
    if (Number.isNaN(parsed.getTime())) continue;
    const active = Math.max(0, Number(row.active_count) || 0);
    totalSnapshots += 1;
    if (!latestAt || parsed.getTime() > Date.parse(latestAt)) {
      latestAt = parsed.toISOString();
      latestCount = active;
    }
    if (toIstDateKey(parsed) === todayIst && active > peakToday) {
      peakToday = active;
    }
    const hourKey = toIstHourKey(parsed);
    const bucket = buckets.get(hourKey);
    if (bucket) {
      bucket.samples += 1;
      bucket.sumCount += active;
      if (active > bucket.peakCount) bucket.peakCount = active;
    }
  }

  const hourly = Array.from(buckets.values()).map((bucket) => ({
    hourStartIso: bucket.hourStartIso,
    istLabel: bucket.istLabel,
    peakCount: bucket.peakCount,
    avgCount: bucket.samples > 0 ? Math.round(bucket.sumCount / bucket.samples) : 0,
    samples: bucket.samples,
  }));

  return {
    available: totalSnapshots > 0,
    totalSnapshots,
    peakToday: totalSnapshots > 0 ? peakToday : null,
    latestCount: totalSnapshots > 0 ? latestCount : null,
    latestAt,
    hourly,
  };
}
