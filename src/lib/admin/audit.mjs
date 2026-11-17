const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const AUDIT_CATEGORIES = ['learning', 'membership', 'ai', 'community', 'feedback'];

/**
 * Parses optional YYYY-MM-DD IST dates into [fromIso, toExclusiveIso] UTC bounds.
 * Throws Error on invalid date strings or inverted ranges.
 */
export function parseIstDateRange(from, to) {
  let fromIso = null;
  let toExclusiveIso = null;

  if (from) {
    if (typeof from !== 'string' || !DATE_RE.test(from)) {
      throw new Error('Invalid start date. Use YYYY-MM-DD.');
    }
    const [y, m, d] = from.split('-').map(Number);
    const utcMs = Date.UTC(y, m - 1, d) - IST_OFFSET_MS;
    if (!Number.isFinite(utcMs) || new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) !== from) {
      throw new Error('Invalid start date.');
    }
    fromIso = new Date(utcMs).toISOString();
  }

  if (to) {
    if (typeof to !== 'string' || !DATE_RE.test(to)) {
      throw new Error('Invalid end date. Use YYYY-MM-DD.');
    }
    const [y, m, d] = to.split('-').map(Number);
    const utcMs = Date.UTC(y, m - 1, d + 1) - IST_OFFSET_MS;
    if (!Number.isFinite(utcMs) || new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10) !== to) {
      throw new Error('Invalid end date.');
    }
    toExclusiveIso = new Date(utcMs).toISOString();
  }

  if (fromIso && toExclusiveIso && fromIso >= toExclusiveIso) {
    throw new Error('Start date must be on or before end date.');
  }

  return { fromIso, toExclusiveIso };
}

function safeActor(actor) {
  if (typeof actor !== 'string' || !actor.trim()) return 'system';
  return actor.trim().slice(0, 120);
}

function safeId(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text.slice(0, 120) : null;
}

export function normalizeLearningAudit(row) {
  const entityType = String(row.entity_type || 'learning');
  const entityId = safeId(row.entity_id);
  return {
    id: `learning:${row.id}`,
    category: 'learning',
    actor: safeActor(row.actor),
    action: String(row.action || 'learning_change'),
    entityType,
    entityId,
    summary: entityId ? `${entityType} (${entityId.slice(0, 36)})` : entityType,
    createdAt: row.created_at,
  };
}

export function normalizeMembershipAudit(row) {
  const recordId = safeId(row.record_id);
  // Keep only non-sensitive metadata keys from detail JSON.
  const detail = row.detail && typeof row.detail === 'object' ? row.detail : {};
  const parts = [];
  if (typeof detail.name === 'string' && detail.name.trim()) parts.push(detail.name.trim().slice(0, 60));
  if (typeof detail.months === 'number') parts.push(`${detail.months} mo`);
  if (typeof detail.amount === 'number') parts.push(`₹${(detail.amount / 100).toFixed(2)}`);
  if (typeof detail.enabled === 'boolean') parts.push(detail.enabled ? 'enabled' : 'disabled');
  if (typeof detail.reason === 'string' && detail.reason.trim()) parts.push(detail.reason.trim().slice(0, 80));
  return {
    id: `membership:${row.id}`,
    category: 'membership',
    actor: safeActor(row.actor),
    action: String(row.action || 'membership_change'),
    entityType: 'membership',
    entityId: recordId,
    summary: parts.length ? parts.join(' · ') : recordId ? `Record ${recordId.slice(0, 36)}` : 'Membership update',
    createdAt: row.created_at,
  };
}

export function normalizeAiAudit(row) {
  const action = String(row.action || 'ai_change');
  // Deliberately omit full settings/override payload from summary to keep responses lean & safe.
  const summaryMap = {
    configuration: 'Updated AI gateway routing, safety, or budget configuration',
    pricing: 'Recorded scheduled AI model pricing update',
    student_allowance_saved: 'Saved per-student AI allowance override or bonus',
    student_allowance_revoked: 'Revoked per-student AI allowance override',
    provider_usage_above_reservation: 'Auto-paused AI after observed usage exceeded reservation',
  };
  return {
    id: `ai:${row.id}`,
    category: 'ai',
    actor: safeActor(row.actor),
    action,
    entityType: 'ai_gateway',
    entityId: safeId(row.id),
    summary: summaryMap[action] ?? `AI gateway event (${action})`,
    createdAt: row.created_at,
  };
}

export function normalizeHubAudit(row) {
  const target = safeId(row.target);
  return {
    id: `community:${row.id}`,
    category: 'community',
    actor: safeActor(row.actor),
    action: String(row.action || 'community_moderation'),
    entityType: 'community',
    entityId: target,
    summary: target ? `Target ${target.slice(0, 48)}` : 'Community moderation update',
    createdAt: row.created_at,
  };
}

export function normalizeFeedbackAudit(row) {
  const reportId = safeId(row.report_id);
  const status = String(row.status || 'updated');
  // Deliberately omit private admin notes and student response text from global audit feed.
  return {
    id: `feedback:${row.id}`,
    category: 'feedback',
    actor: safeActor(row.actor),
    action: `feedback_${status}`,
    entityType: 'student_feedback',
    entityId: reportId,
    summary: reportId ? `Report ${reportId.slice(0, 8)} marked ${status}` : `Feedback report marked ${status}`,
    createdAt: row.created_at,
  };
}

/**
 * @param {Array<{ id: string; category: string; actor: string; action: string; entityType: string; entityId: string | null; summary: string; createdAt: string }>} events
 * @param {{ category?: string; q?: string; fromIso?: string | null; toExclusiveIso?: string | null; page?: number; pageSize?: number }} [options]
 */
export function filterAndPaginateAudit(events, { category = 'all', q = '', fromIso = null, toExclusiveIso = null, page = 1, pageSize = 25 } = {}) {
  const term = typeof q === 'string' ? q.trim().toLowerCase() : '';
  const filtered = events
    .filter((item) => {
      if (category && category !== 'all' && item.category !== category) return false;
      if (fromIso && item.createdAt < fromIso) return false;
      if (toExclusiveIso && item.createdAt >= toExclusiveIso) return false;
      if (term) {
        const haystack = [item.action, item.actor, item.entityType, item.entityId ?? '', item.summary]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (timeDiff !== 0) return timeDiff;
      return b.id.localeCompare(a.id);
    });

  const safeSize = Math.max(1, Math.min(50, Number(pageSize) || 25));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.max(1, Math.min(totalPages, Number(page) || 1));
  const start = (safePage - 1) * safeSize;
  const items = filtered.slice(start, start + safeSize);

  return {
    items,
    pagination: {
      page: safePage,
      pageSize: safeSize,
      total,
      totalPages,
      hasPrev: safePage > 1,
      hasNext: safePage < totalPages,
    },
  };
}
