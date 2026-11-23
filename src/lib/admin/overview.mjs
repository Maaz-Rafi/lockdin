const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Computes the UTC ISO timestamp for the start of a rolling N-day window in IST
 * (inclusive of today + previous N-1 IST calendar days, starting at 00:00:00 IST).
 */
export function rollingIstWindowStart(days = 7, now = new Date()) {
  const istMs = now.getTime() + IST_OFFSET_MS;
  const istDate = new Date(istMs);
  const startOfTodayIstUtcMs =
    Date.UTC(istDate.getUTCFullYear(), istDate.getUTCMonth(), istDate.getUTCDate()) - IST_OFFSET_MS;
  const startMs = startOfTodayIstUtcMs - (Math.max(1, days) - 1) * 24 * 60 * 60 * 1000;
  return new Date(startMs).toISOString();
}

/**
 * Formats a UTC ISO timestamp as a short IST date label (e.g. "12 Nov 2026").
 */
export function formatIstDateLabel(iso) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

/**
 * Aggregates approved question counts per subject using real DB rows.
 * @param {{ approved?: number; draft?: number; retired?: number; approvedRows?: Array<{ subject_id?: string | null }>; subjects?: Array<{ id: string; name?: string | null; code?: string | null }> }} input
 */
export function summarizeQuestionBank({ approved = 0, draft = 0, retired = 0, approvedRows = [], subjects = [] } = {}) {
  const subjectMap = new Map(
    subjects.map((s) => [s.id, { id: s.id, name: s.name || 'Untitled subject', code: s.code || '' }]),
  );
  const counts = new Map();
  for (const row of approvedRows) {
    if (!row?.subject_id) continue;
    counts.set(row.subject_id, (counts.get(row.subject_id) ?? 0) + 1);
  }
  const bySubject = [...counts.entries()]
    .map(([subjectId, count]) => {
      const meta = subjectMap.get(subjectId);
      return {
        subjectId,
        name: meta?.name ?? 'Unknown subject',
        code: meta?.code ?? '',
        approvedCount: count,
      };
    })
    .sort((a, b) => b.approvedCount - a.approvedCount || a.name.localeCompare(b.name));

  return {
    approved: Number(approved) || 0,
    draft: Number(draft) || 0,
    retired: Number(retired) || 0,
    bySubject,
  };
}

/**
 * Classifies only a confirmed missing relation as an unavailable optional module.
 * Permission, column, cache, and other database errors remain errors.
 * @param {Array<{ error?: { code?: string; message?: string } | null }>} results
 * @param {string} tableName
 * @returns {'available' | 'missing_table' | 'error'}
 */
export function optionalTableQueryState(results, tableName) {
  if (!Array.isArray(results) || results.length === 0 || !tableName) return 'error';

  const states = results.map(({ error } = {}) => {
    if (!error) return 'available';
    if (error.code === '42P01') return 'missing_table';

    const message = String(error.message || '').toLowerCase();
    const qualifiedTable = `public.${String(tableName).toLowerCase()}`;
    if (error.code === 'PGRST205' && message.includes(qualifiedTable)) return 'missing_table';
    return 'error';
  });

  if (states.every((state) => state === 'available')) return 'available';
  if (states.every((state) => state === 'missing_table')) return 'missing_table';
  return 'error';
}

export function buildAdminOverview({
  now = new Date(),
  windowDays = 7,
  windowStartIso,
  students,
  battles,
  questionBank,
  operations,
  providerName,
  availability: requestedAvailability = {},
}) {
  const startIso = windowStartIso ?? rollingIstWindowStart(windowDays, now);
  const availability = {
    battles: requestedAvailability.battles === 'missing_table' ? 'missing_table' : 'available',
    questionBank: requestedAvailability.questionBank === 'missing_table' ? 'missing_table' : 'available',
    feedback: requestedAvailability.feedback === 'missing_table' ? 'missing_table' : 'available',
    communityReports: requestedAvailability.communityReports === 'missing_table' ? 'missing_table' : 'available',
  };
  const optionalNumber = (value, status) => status === 'available' ? Number(value) || 0 : null;

  return {
    generatedAt: now.toISOString(),
    window: {
      days: windowDays,
      startIso,
      label: `Last ${windowDays} IST days (since ${formatIstDateLabel(startIso)})`,
    },
    students: {
      approvedTotal: Number(students.approvedTotal) || 0,
      approvedNewInWindow: Number(students.approvedNewInWindow) || 0,
      pendingTotal: Number(students.pendingTotal) || 0,
      restrictedTotal: Number(students.restrictedTotal) || 0,
      totalRegistered: Number(students.totalRegistered) || 0,
    },
    battles: {
      completed: optionalNumber(battles.completed, availability.battles),
      forfeited: optionalNumber(battles.forfeited, availability.battles),
      activeOrWaiting: optionalNumber(battles.activeOrWaiting, availability.battles),
    },
    questionBank: {
      ...questionBank,
      available: availability.questionBank === 'available',
      approved: optionalNumber(questionBank.approved, availability.questionBank),
      draft: optionalNumber(questionBank.draft, availability.questionBank),
      retired: optionalNumber(questionBank.retired, availability.questionBank),
      bySubject: availability.questionBank === 'available' ? questionBank.bySubject : [],
    },
    operations: {
      publishedSubjects: Number(operations.publishedSubjects) || 0,
      publishedResources: Number(operations.publishedResources) || 0,
      openFeedback: optionalNumber(operations.openFeedback, availability.feedback),
      openCommunityReports: optionalNumber(operations.openCommunityReports, availability.communityReports),
    },
    availability,
    provider: providerName || 'gemini',
  };
}
