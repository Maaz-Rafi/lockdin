import { adminContext, failure, json, LearningError } from '@/lib/learning/server';
import {
  ACTIVITY_FEATURES,
  ACTIVITY_STATUSES,
  activityToCsv,
  computeActivityAnalytics,
  FEATURE_DISPLAY_NAMES,
  STATUS_DISPLAY_NAMES,
} from '@/lib/learning/activity-analytics.mjs';
import { rollingIstWindowStart } from '@/lib/admin/overview.mjs';
import { readGatewayConfig } from '@/lib/ai/gateway';
import { provider } from '@/lib/ai/provider';

function parseDateWindow(rangeParam: string | null) {
  if (rangeParam === 'today') return { range: 'today' as const, days: 1 };
  if (rangeParam === '30d') return { range: '30d' as const, days: 30 };
  return { range: '7d' as const, days: 7 };
}

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const params = new URL(request.url).searchParams;
    const { range, days } = parseDateWindow(params.get('range'));
    const featureFilter = (params.get('feature') || 'all').trim();
    const statusFilter = (params.get('status') || 'all').trim();
    const search = (params.get('q') || '').trim().toLowerCase().slice(0, 100);
    const format = params.get('format') === 'csv' ? 'csv' : 'json';

    if (featureFilter !== 'all' && !ACTIVITY_FEATURES.includes(featureFilter)) {
      throw new LearningError(400, 'Choose a valid activity feature filter.');
    }
    if (statusFilter !== 'all' && !ACTIVITY_STATUSES.includes(statusFilter)) {
      throw new LearningError(400, 'Choose a valid activity status filter.');
    }

    const now = new Date();
    const startIso = rollingIstWindowStart(days, now);
    // Also fetch the full calendar month for budget remaining calculation if range is smaller
    const monthStartIso = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 19_800_000,
    ).toISOString();
    const fetchSince = startIso < monthStartIso ? startIso : monthStartIso;

    const [activityResult, gatewayConfig, financeResult] = await Promise.all([
      db
        .from('activity_log')
        .select('id,created_at,user_id,feature,action,status,summary,cost_inr,duration_ms,metadata')
        .gte('created_at', fetchSince)
        .order('created_at', { ascending: false })
        .limit(1500),
      readGatewayConfig(db).catch(() => null),
      provider() === 'openai'
        ? db.rpc('ai_openai_finance').then((r) => (r.error ? null : r.data))
        : Promise.resolve(null),
    ]);

    if (activityResult.error) {
      if (activityResult.error.code === '42P01' || activityResult.error.code === 'PGRST205') {
        return json({
          available: false,
          migrationRequired: true,
          range,
          analytics: computeActivityAnalytics([], { now }),
          rows: [],
        });
      }
      throw new LearningError(503, 'Activity log could not be loaded.');
    }

    const rawRows = (activityResult.data ?? []) as Array<{
      id: string;
      created_at: string;
      user_id: string | null;
      feature: string;
      action: string;
      status: string;
      summary: string;
      cost_inr: number | null;
      duration_ms: number | null;
      metadata: Record<string, unknown>;
    }>;

    const userIds = [...new Set(rawRows.map((r) => r.user_id).filter((id): id is string => Boolean(id)))];
    const profileMap = new Map<string, { full_name: string | null; nickname: string | null; email: string }>();
    if (userIds.length > 0) {
      for (let i = 0; i < userIds.length; i += 200) {
        const chunk = userIds.slice(i, i + 200);
        const { data: profiles } = await db
          .from('profiles')
          .select('id,full_name,nickname,email')
          .in('id', chunk);
        for (const p of profiles ?? []) {
          profileMap.set(p.id, p);
        }
      }
    }

    const enrichedAll = rawRows.map((row) => {
      const profile = row.user_id ? profileMap.get(row.user_id) : undefined;
      const studentName = profile?.nickname || profile?.full_name || 'Student';
      const studentEmail = profile?.email || '';
      return {
        id: row.id,
        createdAt: row.created_at,
        userId: row.user_id,
        studentName,
        studentEmail,
        feature: row.feature,
        featureLabel: FEATURE_DISPLAY_NAMES[row.feature] || row.feature,
        action: row.action,
        status: row.status,
        statusLabel: STATUS_DISPLAY_NAMES[row.status] || row.status,
        summary: row.summary || '',
        costInr: row.cost_inr,
        durationMs: row.duration_ms,
        metadata: row.metadata ?? {},
      };
    });

    const monthlyBudgetInr = (() => {
      const paidMonthly = gatewayConfig?.paidControls?.monthlyInr;
      if (typeof paidMonthly === 'number' && Number.isFinite(paidMonthly) && paidMonthly > 0) {
        return paidMonthly;
      }
      const globalUsdRule = gatewayConfig?.rules?.find(
        (r) => !r.scope && !r.feature && !r.model && r.window === 'month' && typeof r.usd === 'number' && r.usd > 0,
      );
      if (globalUsdRule?.usd && typeof gatewayConfig?.fx === 'number' && gatewayConfig.fx > 0) {
        return globalUsdRule.usd * gatewayConfig.fx;
      }
      return null;
    })();

    const windowRows = enrichedAll.filter((r) => r.createdAt >= startIso);
    const analytics = computeActivityAnalytics(windowRows, {
      monthlyBudgetInr,
      confirmedCostTodayInr: financeResult?.inrToday ?? null,
      now,
    });

    const filteredRows = windowRows.filter((row) => {
      if (featureFilter !== 'all' && row.feature !== featureFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (search) {
        const hay = `${row.studentName} ${row.studentEmail} ${row.summary} ${row.featureLabel}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (format === 'csv') {
      const csv = activityToCsv(filteredRows);
      const stamp = new Date().toISOString().slice(0, 10);
      return new Response(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="lockdin-activity-${range}-${stamp}.csv"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return json({
      available: true,
      migrationRequired: false,
      range,
      analytics,
      rows: filteredRows.slice(0, 200),
      totalMatching: filteredRows.length,
    });
  } catch (error) {
    return failure(error);
  }
}
