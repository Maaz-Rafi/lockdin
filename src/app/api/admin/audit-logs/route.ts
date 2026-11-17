import { adminContext, failure, json, LearningError } from '@/lib/learning/server';
import {
  AUDIT_CATEGORIES,
  filterAndPaginateAudit,
  normalizeAiAudit,
  normalizeFeedbackAudit,
  normalizeHubAudit,
  normalizeLearningAudit,
  normalizeMembershipAudit,
  parseIstDateRange,
} from '@/lib/admin/audit.mjs';

const PER_TABLE_LIMIT = 200;

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const params = new URL(request.url).searchParams;
    const rawCategory = (params.get('category') || 'all').trim().toLowerCase();
    if (rawCategory !== 'all' && !AUDIT_CATEGORIES.includes(rawCategory)) {
      throw new LearningError(400, 'Choose a valid audit category.');
    }

    const q = (params.get('q') || '').trim().slice(0, 100);
    const from = params.get('from')?.trim() || '';
    const to = params.get('to')?.trim() || '';
    const page = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1);
    const pageSize = Math.max(10, Math.min(50, Number.parseInt(params.get('pageSize') || '25', 10) || 25));

    let range: { fromIso: string | null; toExclusiveIso: string | null };
    try {
      range = parseIstDateRange(from || null, to || null);
    } catch (err) {
      throw new LearningError(400, err instanceof Error ? err.message : 'Invalid date range.');
    }

    const wanted = (cat: string) => rawCategory === 'all' || rawCategory === cat;

    const applyRange = <T extends { gte: (col: string, val: string) => T; lt: (col: string, val: string) => T }>(
      query: T,
    ): T => {
      let next = query;
      if (range.fromIso) next = next.gte('created_at', range.fromIso);
      if (range.toExclusiveIso) next = next.lt('created_at', range.toExclusiveIso);
      return next;
    };

    const [learning, membership, ai, community, feedback] = await Promise.all([
      wanted('learning')
        ? applyRange(
            db
              .from('learning_audit_logs')
              .select('id,actor,action,entity_type,entity_id,created_at')
              .order('created_at', { ascending: false })
              .limit(PER_TABLE_LIMIT),
          )
        : Promise.resolve({ data: [], error: null }),
      wanted('membership')
        ? applyRange(
            db
              .from('membership_audit')
              .select('id,actor,action,record_id,detail,created_at')
              .order('created_at', { ascending: false })
              .limit(PER_TABLE_LIMIT),
          )
        : Promise.resolve({ data: [], error: null }),
      wanted('ai')
        ? applyRange(
            db
              .from('ai_gateway_audit')
              .select('id,actor,action,created_at')
              .order('created_at', { ascending: false })
              .limit(PER_TABLE_LIMIT),
          )
        : Promise.resolve({ data: [], error: null }),
      wanted('community')
        ? applyRange(
            db
              .from('hub_audit')
              .select('id,actor,action,target,created_at')
              .order('created_at', { ascending: false })
              .limit(PER_TABLE_LIMIT),
          )
        : Promise.resolve({ data: [], error: null }),
      wanted('feedback')
        ? applyRange(
            db
              .from('student_feedback_changes')
              .select('id,report_id,actor,status,created_at')
              .order('created_at', { ascending: false })
              .limit(PER_TABLE_LIMIT),
          )
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (learning.error || membership.error || ai.error || community.error || feedback.error) {
      throw new LearningError(503, 'Audit log records could not be loaded from the database.');
    }

    const combined = [
      ...(learning.data ?? []).map(normalizeLearningAudit),
      ...(membership.data ?? []).map(normalizeMembershipAudit),
      ...(ai.data ?? []).map(normalizeAiAudit),
      ...(community.data ?? []).map(normalizeHubAudit),
      ...(feedback.data ?? []).map(normalizeFeedbackAudit),
    ];

    const result = filterAndPaginateAudit(combined, {
      category: rawCategory,
      q,
      fromIso: range.fromIso,
      toExclusiveIso: range.toExclusiveIso,
      page,
      pageSize,
    });

    return json({
      ...result,
      filters: { category: rawCategory, q, from, to },
      categories: AUDIT_CATEGORIES,
    });
  } catch (error) {
    return failure(error);
  }
}
