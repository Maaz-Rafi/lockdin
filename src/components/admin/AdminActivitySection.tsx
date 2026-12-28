'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Download,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  ACTIVITY_FEATURES,
  ACTIVITY_STATUSES,
  FEATURE_DISPLAY_NAMES,
  STATUS_DISPLAY_NAMES,
} from '@/lib/learning/activity-analytics.mjs';

interface ActivityRow {
  id: string;
  createdAt: string;
  userId: string | null;
  studentName: string;
  studentEmail: string;
  feature: string;
  featureLabel: string;
  action: string;
  status: string;
  statusLabel: string;
  summary: string;
  costInr: number | null;
  durationMs: number | null;
  metadata: Record<string, unknown>;
}

interface ActivityAnalyticsPayload {
  available: boolean;
  migrationRequired?: boolean;
  range: 'today' | '7d' | '30d';
  analytics: {
    cards: {
      studentsActiveToday: number;
      aiQuestionsToday: number;
      aiSpentTodayEstimatedInr: number;
      aiSpentTodayConfirmedInr: number | null;
      budgetConfigured: boolean;
      monthlyBudgetInr: number | null;
      budgetLeftInr: number | null;
      budgetLeftPct: number | null;
    };
    featureRanking: Array<{ feature: string; label: string; count: number }>;
    topStudents: Array<{
      userId: string;
      studentName: string;
      studentEmail: string;
      requests: number;
      aiRequests: number;
      estimatedInr: number;
    }>;
    dailyTrend: Array<{ day: string; count: number; estimatedInr: number }>;
    insights: string[];
    totals: {
      events: number;
      failedCount: number;
      limitReachedCount: number;
      activeStudents: number;
    };
  };
  rows: ActivityRow[];
  totalMatching?: number;
}

function formatFriendlyTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const nowIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const dateIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date);
  const timeStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  if (nowIst === dateIst) return `Today, ${timeStr}`;
  const dayStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
  }).format(date);
  return `${dayStr}, ${timeStr}`;
}

function statusPillClass(status: string) {
  if (status === 'completed') {
    return 'bg-[var(--success-soft)] text-[var(--success-text)] border-[var(--success)]';
  }
  if (status === 'blocked_limit') {
    return 'bg-[var(--accent-soft)] text-[var(--amber-soft-text)] border-[var(--accent)]';
  }
  if (status === 'failed') {
    return 'bg-[var(--danger-soft)] text-[var(--danger-text)] border-[var(--danger)]';
  }
  return 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent)]';
}

export function AdminActivitySection({
  title = 'Activity & Usage Overview',
  subtitle = 'Real recorded student activity across AI, Notes Vault, Quizzes, Battles, Rescue Kit, and Community.',
  features,
  compact = false,
}: {
  title?: string;
  subtitle?: string;
  features?: string[];
  compact?: boolean;
}) {
  const defaultFeature = features && features.length === 1 ? features[0] : 'all';
  const [range, setRange] = useState<'today' | '7d' | '30d'>('7d');
  const [feature, setFeature] = useState<string>(defaultFeature);
  const [status, setStatus] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<ActivityAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedRow, setSelectedRow] = useState<ActivityRow | null>(null);

  const fetchActivity = useCallback(
    async (signal?: AbortSignal) => {
      const params = new URLSearchParams({ range, feature, status });
      if (search) params.set('q', search);
      const res = await fetch(`/api/admin/activity?${params.toString()}`, {
        cache: 'no-store',
        signal,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        throw new Error(body?.error || 'Activity analytics could not be loaded.');
      }
      return body as ActivityAnalyticsPayload;
    },
    [range, feature, status, search],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await fetchActivity();
      setData(payload);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Activity analytics could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [fetchActivity]);

  useEffect(() => {
    const controller = new AbortController();
    fetchActivity(controller.signal)
      .then((payload) => {
        if (!controller.signal.aborted) {
          setError('');
          setData(payload);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(err instanceof Error ? err.message : 'Activity analytics could not be loaded.');
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [fetchActivity]);

  const featureScopeRows = useMemo(() => {
    if (!data?.rows) return [];
    if (!features || features.length === 0) return data.rows;
    return data.rows.filter((row) => features.includes(row.feature));
  }, [data, features]);

  const csvHref = useMemo(() => {
    const params = new URLSearchParams({ range, feature, status, format: 'csv' });
    if (search) params.set('q', search);
    return `/api/admin/activity?${params.toString()}`;
  }, [range, feature, status, search]);

  const cards = data?.analytics.cards;

  return (
    <section aria-label={title} className="space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--text)]">{title}</h2>
          <p className="text-xs text-[var(--text-2)]">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Date range" className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--bg)] p-0.5 text-xs">
            {(
              [
                ['today', 'Today'],
                ['7d', '7 days'],
                ['30d', '30 days'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={range === value}
                onClick={() => setRange(value)}
                className={`min-h-8 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                  range === value
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <a
            href={csvHref}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export to CSV</span>
          </a>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-xs text-[var(--danger-text)]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-[var(--danger)] bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--text)]"
          >
            Retry
          </button>
        </div>
      )}

      {data?.migrationRequired && (
        <div className="rounded-xl border border-[var(--warning)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--amber-soft-text)]">
          The central <code>activity_log</code> migration has not been applied to this database yet. Apply the migration to begin recording events.
        </div>
      )}

      {/* Summary Cards */}
      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" role="status" aria-label="Loading activity metrics">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4">
              <div className="h-3 w-24 rounded bg-[var(--surface-2)]" />
              <div className="mt-3 h-7 w-16 rounded bg-[var(--surface-2)]" />
            </div>
          ))}
        </div>
      ) : data && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
              <span>Students active today</span>
              <Users className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
              {cards?.studentsActiveToday ?? 0}
            </div>
            <div className="text-xs text-[var(--text-2)]">Unique signed-in actors today (IST)</div>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
              <span>AI questions asked today</span>
              <Sparkles className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
              {cards?.aiQuestionsToday ?? 0}
            </div>
            <div className="text-xs text-[var(--text-2)]">Study Companion &amp; pack requests</div>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
              <span>AI money spent today</span>
              <Wallet className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
              {cards?.aiSpentTodayConfirmedInr != null
                ? `₹${cards.aiSpentTodayConfirmedInr.toFixed(2)}`
                : `₹${(cards?.aiSpentTodayEstimatedInr ?? 0).toFixed(2)}`}
            </div>
            <div className="text-xs text-[var(--text-2)]">
              {cards?.aiSpentTodayConfirmedInr != null
                ? 'Provider-reported estimate'
                : 'Estimated from logged events'}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
              <span>{cards?.budgetConfigured ? 'AI budget left this month' : 'AI limit'}</span>
              <Activity className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
              {cards?.budgetConfigured && cards.budgetLeftInr != null
                ? `₹${cards.budgetLeftInr.toFixed(2)}`
                : 'Per student'}
            </div>
            <div className="text-xs text-[var(--text-2)]">
              {cards?.budgetConfigured && cards.budgetLeftPct != null
                ? `${cards.budgetLeftPct}% remaining of ₹${cards.monthlyBudgetInr?.toFixed(2)}`
                : 'No cap for the whole site. Change the amount in Budget policies.'}
            </div>
          </div>
        </div>
      )}

      {/* Insights Panel */}
      {data && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-text)]">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            <span>Plain-English Insights (calculated from recorded events)</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-[var(--text)]">
            {data.analytics.insights.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Charts & Top Students (full view) */}
      {!compact && data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Feature ranking bar chart */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-[var(--text)]">Feature ranking</h3>
            {data.analytics.featureRanking.length === 0 ? (
              <p className="text-xs text-[var(--text-2)]">No activity yet</p>
            ) : (
              (() => {
                const maxCount = Math.max(1, ...data.analytics.featureRanking.map((f) => f.count));
                return (
                  <div className="space-y-2">
                    {data.analytics.featureRanking.map((item) => (
                      <div key={item.feature} className="space-y-1 text-xs">
                        <div className="flex justify-between gap-2">
                          <span className="truncate font-medium text-[var(--text)]">{item.label}</span>
                          <span className="font-mono tabular-nums text-[var(--text-2)]">{item.count}</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{ width: `${Math.max(4, Math.round((item.count / maxCount) * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()
            )}
          </div>

          {/* Daily trend chart */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-[var(--text)]">Daily activity trend (IST)</h3>
            {data.analytics.dailyTrend.length === 0 ? (
              <p className="text-xs text-[var(--text-2)]">No activity yet</p>
            ) : (
              (() => {
                const maxDay = Math.max(1, ...data.analytics.dailyTrend.map((d) => d.count));
                return (
                  <div className="space-y-2">
                    <div className="flex h-28 items-end gap-1 pt-2">
                      {data.analytics.dailyTrend.map((day) => (
                        <div
                          key={day.day}
                          title={`${day.day}: ${day.count} actions (₹${day.estimatedInr.toFixed(2)})`}
                          className="flex-1 rounded-t bg-[var(--accent)]"
                          style={{ height: `${Math.max(6, Math.round((day.count / maxDay) * 100))}%` }}
                        />
                      ))}
                    </div>
                    <div className="flex justify-between text-xs text-[var(--text-2)]">
                      <span>{data.analytics.dailyTrend[0]?.day}</span>
                      <span>{data.analytics.dailyTrend[data.analytics.dailyTrend.length - 1]?.day}</span>
                    </div>
                  </div>
                );
              })()
            )}
          </div>

          {/* Top 10 students by usage */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-4 space-y-2.5">
            <h3 className="text-sm font-semibold text-[var(--text)]">Top 10 students by usage</h3>
            {data.analytics.topStudents.length === 0 ? (
              <p className="text-xs text-[var(--text-2)]">No activity yet</p>
            ) : (
              <ul className="divide-y divide-[var(--line)] text-xs max-h-40 overflow-y-auto">
                {data.analytics.topStudents.map((s) => (
                  <li key={s.userId} className="flex items-center justify-between gap-2 py-1.5">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[var(--text)]">{s.studentName}</div>
                      <div className="truncate text-[var(--text-2)]">{s.studentEmail}</div>
                    </div>
                    <span className="shrink-0 font-mono tabular-nums font-semibold text-[var(--accent-text)]">
                      {s.requests} actions
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Who used what table + filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--text)]">Who used what</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(searchInput.trim());
            }}
            className="flex flex-wrap items-center gap-2 text-xs"
          >
            {(!features || features.length !== 1) && (
              <select
                aria-label="Filter by feature"
                value={feature}
                onChange={(e) => setFeature(e.target.value)}
                className="min-h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-[var(--text)]"
              >
                <option value="all">All features</option>
                {(features && features.length > 0 ? features : ACTIVITY_FEATURES).map((key) => (
                  <option key={key} value={key}>
                    {FEATURE_DISPLAY_NAMES[key] || key}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter by result status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="min-h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] px-2.5 py-1.5 text-[var(--text)]"
            >
              <option value="all">All results</option>
              {ACTIVITY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_DISPLAY_NAMES[s] || s}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--text-2)]" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search student or summary"
                  placeholder="Student name, email, or topic..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  className="min-h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] pl-8 pr-2.5 py-1.5 text-[var(--text)] placeholder:text-[var(--text-3)]"
                />
              </div>
              <button
                type="submit"
                className="min-h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1.5 font-semibold text-[var(--text)] hover:border-[var(--accent)]"
              >
                Search
              </button>
            </div>
          </form>
        </div>

        {loading && !data ? (
          <Shimmer label="Loading activity records…" />
        ) : featureScopeRows.length === 0 ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] p-6 text-center text-xs text-[var(--text-2)]">
            No activity yet
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-2)] text-[var(--text-2)]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Time</th>
                  <th className="px-3 py-2.5 font-semibold">Student</th>
                  <th className="px-3 py-2.5 font-semibold">Feature</th>
                  <th className="px-3 py-2.5 font-semibold">What they asked / did</th>
                  <th className="px-3 py-2.5 font-semibold">Result</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)] bg-[var(--bg)]">
                {featureScopeRows.slice(0, compact ? 15 : 50).map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => setSelectedRow(row)}
                    className="cursor-pointer transition-colors hover:bg-[var(--surface-3)]"
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-[var(--text-2)]">
                      {formatFriendlyTime(row.createdAt)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-[var(--text)]">{row.studentName}</div>
                      {row.studentEmail && (
                        <div className="text-[var(--text-2)]">{row.studentEmail}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-[var(--accent-text)]">
                      {row.featureLabel}
                    </td>
                    <td className="max-w-xs truncate px-3 py-2 text-[var(--text)]">
                      {row.summary || row.action}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${statusPillClass(row.status)}`}>
                        {row.statusLabel}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-[var(--text)]">
                      {row.costInr != null ? `₹${Number(row.costInr).toFixed(2)}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Row Detail Panel */}
      {selectedRow && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Activity details"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setSelectedRow(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3 text-xs shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--text)]">Activity Detail</h3>
              <button
                type="button"
                aria-label="Close activity detail"
                onClick={() => setSelectedRow(null)}
                className="rounded-lg p-1.5 text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-[var(--text-2)]">Time (IST)</dt>
                <dd className="font-medium text-[var(--text)]">{formatFriendlyTime(selectedRow.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-2)]">Student</dt>
                <dd className="font-medium text-[var(--text)]">
                  {selectedRow.studentName} {selectedRow.studentEmail ? `(${selectedRow.studentEmail})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-2)]">Feature &amp; Action</dt>
                <dd className="font-medium text-[var(--accent-text)]">{selectedRow.featureLabel} · {selectedRow.action}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-2)]">Result</dt>
                <dd className="font-medium text-[var(--text)]">{selectedRow.statusLabel}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-2)]">Cost &amp; Duration</dt>
                <dd className="font-mono text-[var(--text)]">
                  {selectedRow.costInr != null ? `₹${Number(selectedRow.costInr).toFixed(4)}` : '₹0.00'}
                  {selectedRow.durationMs != null ? ` · ${selectedRow.durationMs} ms` : ''}
                </dd>
              </div>
            </dl>
            <div>
              <div className="text-[var(--text-2)] mb-1">Summary (sanitized 120-char preview)</div>
              <p className="rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 text-[var(--text)] break-words">
                {selectedRow.summary || 'No summary text'}
              </p>
            </div>
            {Object.keys(selectedRow.metadata || {}).length > 0 && (
              <div>
                <div className="text-[var(--text-2)] mb-1">Details</div>
                <pre className="overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2.5 text-[var(--text-2)]">
                  {JSON.stringify(selectedRow.metadata, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
