export const ACTIVITY_FEATURES = [
  'ai_study_companion',
  'quiz_arena',
  'battle_arena',
  'doubt_drop',
  'rescue_kit',
  'notes_vault_view',
  'notes_download',
  'community',
  'guide_mode',
  'other',
];

export const ACTIVITY_STATUSES = [
  'completed',
  'failed',
  'blocked_limit',
  'pending',
];

/** @type {Record<string, string>} */
export const FEATURE_DISPLAY_NAMES = {
  ai_study_companion: 'AI Study Companion',
  quiz_arena: 'Quiz Arena',
  battle_arena: 'Battle Arena',
  doubt_drop: 'Doubt Drop',
  rescue_kit: 'Rescue Kit',
  notes_vault_view: 'Notes Vault View',
  notes_download: 'Notes Download',
  community: 'Community',
  guide_mode: 'Guide Mode',
  other: 'Other',
};

/** @type {Record<string, string>} */
export const STATUS_DISPLAY_NAMES = {
  completed: 'Completed',
  failed: 'Failed',
  blocked_limit: 'Limit reached',
  pending: 'Waiting',
};

export const ALLOWED_METADATA_KEYS = new Set([
  'subjectId',
  'subjectName',
  'chapterId',
  'resourceId',
  'resourceTitle',
  'toolType',
  'difficulty',
  'questionCount',
  'roomId',
  'model',
  'provider',
  'costEstimated',
  'errorCode',
  'sourceCount',
  'fileKind',
  'mode',
  'purpose',
  'missionId',
  'topicId',
  'messageId',
]);

export function redactSensitiveText(raw) {
  let text = String(raw || '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[redacted-email]');
  text = text.replace(/\b(?:\+?\d[\d\s-]{8,14}\d)\b/g, '[redacted-phone]');
  text = text.replace(/\b(?:sk-[A-Za-z0-9_-]{10,}|AIza[A-Za-z0-9_-]{12,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]+)?|Bearer\s+\S{8,})\b/gi, '[redacted-secret]');
  return text.trim();
}

export function sanitizeActivitySummary(raw, maxLength = 120) {
  const cleaned = redactSensitiveText(raw);
  if (!cleaned) return '';
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, Math.max(0, maxLength - 3)).trimEnd() + '...';
}

export function filterActivityMetadata(rawMetadata) {
  if (!rawMetadata || typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) {
    return {};
  }
  const safe = {};
  for (const [key, value] of Object.entries(rawMetadata)) {
    if (!ALLOWED_METADATA_KEYS.has(key) || value === undefined || value === null) continue;
    if (typeof value === 'boolean') {
      safe[key] = value;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      safe[key] = value;
    } else if (typeof value === 'string') {
      const cleaned = sanitizeActivitySummary(value, 120);
      if (cleaned) safe[key] = cleaned;
    }
  }
  return safe;
}

export function escapeCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function activityToCsv(rows) {
  const headers = [
    'Time (IST)',
    'Student Name',
    'Student Email',
    'Feature',
    'Action',
    'Summary',
    'Result',
    'Cost (INR)',
    'Duration (ms)',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of Array.isArray(rows) ? rows : []) {
    const timeIst = row.createdAt
      ? new Date(row.createdAt).toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : '';
    lines.push(
      [
        timeIst,
        row.studentName || 'Unknown student',
        row.studentEmail || '',
        FEATURE_DISPLAY_NAMES[row.feature] || row.feature,
        row.action || '',
        row.summary || '',
        STATUS_DISPLAY_NAMES[row.status] || row.status,
        row.costInr != null ? Number(row.costInr).toFixed(4) : '',
        row.durationMs != null ? String(row.durationMs) : '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\r\n');
}

function toIstDateKey(isoOrDate) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(isoOrDate));
}

function toIstHour(isoOrDate) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date(isoOrDate));
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '0';
  return Number.parseInt(hourStr, 10) % 24;
}

function formatHourLabel(hour24) {
  const normalized = ((hour24 % 24) + 24) % 24;
  const period = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${h12} ${period}`;
}

/**
 * Computes admin activity analytics metrics and plain-English insights.
 * @param {any[]} rows
 * @param {{ monthlyBudgetInr?: number | null; confirmedCostTodayInr?: number | null; now?: Date }} [options]
 */
export function computeActivityAnalytics(rows, { monthlyBudgetInr = null, confirmedCostTodayInr = null, now = new Date() } = {}) {
  const events = Array.isArray(rows) ? rows : [];
  const todayIst = toIstDateKey(now);

  const activeUsersToday = new Set();
  const activeUsersWindow = new Set();
  let aiQuestionsToday = 0;
  let aiSpentTodayEstimated = 0;
  let aiSpentMonthEstimated = 0;
  let limitReachedCount = 0;
  let failedCount = 0;

  const featureCounts = new Map();
  const studentCounts = new Map();
  const dailyMap = new Map();
  const hourBuckets = Array.from({ length: 24 }, () => 0);

  for (const row of events) {
    const dayKey = toIstDateKey(row.createdAt);
    const feature = ACTIVITY_FEATURES.includes(row.feature) ? row.feature : 'other';
    const cost = row.costInr != null && Number.isFinite(Number(row.costInr)) ? Number(row.costInr) : 0;

    if (row.userId) activeUsersWindow.add(row.userId);

    if (dayKey === todayIst) {
      if (row.userId) activeUsersToday.add(row.userId);
      if (feature === 'ai_study_companion') aiQuestionsToday += 1;
      aiSpentTodayEstimated += cost;
    }
    if (dayKey.slice(0, 7) === todayIst.slice(0, 7)) {
      aiSpentMonthEstimated += cost;
    }
    if (row.status === 'blocked_limit') limitReachedCount += 1;
    if (row.status === 'failed') failedCount += 1;

    featureCounts.set(feature, (featureCounts.get(feature) ?? 0) + 1);

    if (row.userId) {
      const existing = studentCounts.get(row.userId) ?? {
        userId: row.userId,
        studentName: row.studentName || 'Student',
        studentEmail: row.studentEmail || '',
        requests: 0,
        aiRequests: 0,
        estimatedInr: 0,
      };
      existing.requests += 1;
      if (feature === 'ai_study_companion') existing.aiRequests += 1;
      existing.estimatedInr += cost;
      studentCounts.set(row.userId, existing);
    }

    const dayEntry = dailyMap.get(dayKey) ?? { day: dayKey, count: 0, estimatedInr: 0 };
    dayEntry.count += 1;
    dayEntry.estimatedInr += cost;
    dailyMap.set(dayKey, dayEntry);

    hourBuckets[toIstHour(row.createdAt)] += 1;
  }

  const featureRanking = [...featureCounts.entries()]
    .map(([feature, count]) => ({
      feature,
      label: FEATURE_DISPLAY_NAMES[feature] || feature,
      count,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const topStudents = [...studentCounts.values()]
    .map((s) => ({ ...s, estimatedInr: +s.estimatedInr.toFixed(2) }))
    .sort((a, b) => b.requests - a.requests || b.estimatedInr - a.estimatedInr)
    .slice(0, 10);

  const dailyTrend = [...dailyMap.values()]
    .map((d) => ({ ...d, estimatedInr: +d.estimatedInr.toFixed(2) }))
    .sort((a, b) => a.day.localeCompare(b.day));

  const budgetConfigured = typeof monthlyBudgetInr === 'number' && Number.isFinite(monthlyBudgetInr) && monthlyBudgetInr > 0;
  const budgetUsedInr = confirmedCostTodayInr != null ? Math.max(aiSpentMonthEstimated, Number(confirmedCostTodayInr)) : aiSpentMonthEstimated;
  const budgetLeftInr = budgetConfigured ? Math.max(0, +(monthlyBudgetInr - budgetUsedInr).toFixed(2)) : null;
  const budgetLeftPct = budgetConfigured ? Math.max(0, Math.min(100, Math.round((budgetLeftInr / monthlyBudgetInr) * 100))) : null;

  const insights = buildPlainEnglishInsights({
    totalEvents: events.length,
    featureRanking,
    hourBuckets,
    limitReachedCount,
    failedCount,
    activeStudentCount: activeUsersWindow.size,
  });

  return {
    cards: {
      studentsActiveToday: activeUsersToday.size,
      aiQuestionsToday,
      aiSpentTodayEstimatedInr: +aiSpentTodayEstimated.toFixed(2),
      aiSpentTodayConfirmedInr: confirmedCostTodayInr != null ? +Number(confirmedCostTodayInr).toFixed(2) : null,
      budgetConfigured,
      monthlyBudgetInr: budgetConfigured ? +monthlyBudgetInr.toFixed(2) : null,
      budgetLeftInr,
      budgetLeftPct,
    },
    featureRanking,
    topStudents,
    dailyTrend,
    insights,
    totals: {
      events: events.length,
      failedCount,
      limitReachedCount,
      activeStudents: activeUsersWindow.size,
    },
  };
}

export function buildPlainEnglishInsights({
  totalEvents,
  featureRanking,
  hourBuckets,
  limitReachedCount,
  failedCount,
  activeStudentCount,
}) {
  if (!totalEvents) {
    return ['No recorded student activity in the selected window yet.'];
  }
  const lines = [];
  if (featureRanking.length >= 2) {
    lines.push(`${featureRanking[0].label} is used more often than ${featureRanking[1].label} (${featureRanking[0].count} vs ${featureRanking[1].count} actions).`);
  } else if (featureRanking.length === 1) {
    lines.push(`${featureRanking[0].label} accounts for all ${featureRanking[0].count} recorded actions.`);
  }

  let bestStart = 0;
  let bestSum = 0;
  for (let h = 0; h < 24; h += 1) {
    const windowSum = hourBuckets[h] + hourBuckets[(h + 1) % 24];
    if (windowSum > bestSum) {
      bestSum = windowSum;
      bestStart = h;
    }
  }
  if (bestSum > 0) {
    lines.push(`Peak activity is between ${formatHourLabel(bestStart)} and ${formatHourLabel((bestStart + 2) % 24)} IST.`);
  }

  if (limitReachedCount > 0) {
    lines.push(`${limitReachedCount} request${limitReachedCount === 1 ? '' : 's'} reached a daily or plan usage limit.`);
  } else {
    lines.push('No students hit daily or plan usage limits during this window.');
  }

  if (failedCount > 0) {
    lines.push(`${failedCount} request${failedCount === 1 ? '' : 's'} failed and may need follow-up.`);
  } else if (activeStudentCount > 0) {
    lines.push(`${activeStudentCount} unique student${activeStudentCount === 1 ? '' : 's'} had recorded activity cleanly with zero failures.`);
  }

  return lines.slice(0, 5);
}
