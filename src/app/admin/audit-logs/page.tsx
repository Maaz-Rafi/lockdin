'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ScrollText,
  ShieldCheck,
  Search,
  RefreshCw,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface AuditItem {
  id: string;
  category: 'learning' | 'membership' | 'ai' | 'community' | 'feedback';
  actor: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
}

interface AuditResponse {
  items: AuditItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasPrev: boolean;
    hasNext: boolean;
  };
}

const CATEGORY_LABELS: Record<string, string> = {
  all: 'All categories',
  learning: 'Curriculum & Learning',
  membership: 'Memberships & Billing',
  ai: 'AI System',
  community: 'Community',
  feedback: 'Student Feedback',
};

const CATEGORY_COLORS: Record<string, string> = {
  learning: 'text-[#B6F36A] border-[#B6F36A]/30 bg-[#B6F36A]/10',
  membership: 'text-[#FBBF24] border-[#FBBF24]/30 bg-[#FBBF24]/10',
  ai: 'text-[#A78BFA] border-[#A78BFA]/30 bg-[#A78BFA]/10',
  community: 'text-[#60A5FA] border-[#60A5FA]/30 bg-[#60A5FA]/10',
  feedback: 'text-[#FF826C] border-[#FF826C]/30 bg-[#FF826C]/10',
};

function formatIstTimestamp(iso: string) {
  return (
    new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }) + ' IST'
  );
}

async function fetchAuditLogs(
  filters: { category: string; query: string; from: string; to: string; page: number },
  signal?: AbortSignal,
): Promise<AuditResponse> {
  const params = new URLSearchParams({
    category: filters.category,
    page: String(filters.page),
    pageSize: '25',
  });
  if (filters.query) params.set('q', filters.query);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);

  const response = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
    cache: 'no-store',
    signal,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    throw new Error(payload?.error || 'Audit logs could not be loaded.');
  }
  return payload as AuditResponse;
}

export default function AdminAuditLogsPage() {
  const [category, setCategory] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [data, setData] = useState<AuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const triggerReload = useCallback(() => {
    setLoading(true);
    setError('');
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchAuditLogs({ category, query, from, to, page }, controller.signal)
      .then((payload) => {
        if (!controller.signal.aborted) {
          setData(payload);
          setError('');
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(err instanceof Error ? err.message : 'Audit logs could not be loaded.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [category, query, from, to, page, reloadNonce]);

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setQuery(searchInput.trim());
  };

  const resetFilters = () => {
    setLoading(true);
    setCategory('all');
    setSearchInput('');
    setQuery('');
    setFrom('');
    setTo('');
    setPage(1);
  };

  const hasFilters = category !== 'all' || query !== '' || from !== '' || to !== '';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-[#FF826C] uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <ScrollText className="w-3.5 h-3.5" />
            <span>Security Compliance &amp; Governance</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Admin Audit Logs
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Live read-only audit records aggregated across learning, membership, AI gateway, community, and feedback tables.
          </p>
        </div>
        <button
          type="button"
          onClick={triggerReload}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-semibold text-[#F1F2F4] transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>

      {/* Security Banner */}
      <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex flex-wrap items-center justify-between gap-2 text-xs text-[#9B9CAA]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0 text-[#4ADE80]" />
          <span>Authorized admin view only. Personal student content, private notes, and raw credentials are excluded.</span>
        </div>
        <span className="text-[10px] text-[#A78BFA] font-bold">Read-Only Audit Trail</span>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleSearchSubmit}
        className="p-4 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
      >
        <label className="grid gap-1 text-xs text-[#9B9CAA]">
          <span>Category</span>
          <select
            aria-label="Audit category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-[#343640] bg-[#111218] px-3 py-2 text-xs text-[#F1F2F4]"
          >
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-xs text-[#9B9CAA]">
          <span>From date (IST)</span>
          <input
            aria-label="From date (IST)"
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-[#343640] bg-[#111218] px-3 py-2 text-xs text-[#F1F2F4]"
          />
        </label>

        <label className="grid gap-1 text-xs text-[#9B9CAA]">
          <span>To date (IST)</span>
          <input
            aria-label="To date (IST)"
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-[#343640] bg-[#111218] px-3 py-2 text-xs text-[#F1F2F4]"
          />
        </label>

        <label className="grid gap-1 text-xs text-[#9B9CAA]">
          <span>Search action, actor, or ID</span>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#9B9CAA] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              aria-label="Search audit logs"
              type="text"
              maxLength={100}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="e.g. publish, grant, configuration"
              className="w-full rounded-lg border border-[#343640] bg-[#111218] pl-8 pr-3 py-2 text-xs text-[#F1F2F4] placeholder:text-[#6B6C7A]"
            />
          </div>
        </label>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={loading}
            className="flex-1 rounded-lg bg-[#B6F36A] px-3 py-2 text-xs font-bold text-[#111218] hover:bg-[#B6F36A]/90 disabled:opacity-50"
          >
            Apply
          </button>
          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-lg border border-[#343640] px-3 py-2 text-xs text-[#F1F2F4] hover:border-[#A78BFA]"
            >
              Reset
            </button>
          )}
        </div>
      </form>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-[#1D1F26] border border-[#FF826C]/50 flex flex-wrap items-center justify-between gap-3 text-xs text-[#FF9B88]"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#FF826C]" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={triggerReload}
            className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#FF826C]/40 text-[#F1F2F4] font-semibold hover:border-[#FF826C]"
          >
            Try again
          </button>
        </div>
      )}

      {/* Results Container */}
      <div className="p-4 sm:p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
        {loading && (
          <p role="status" className="text-xs text-[#9B9CAA] py-6 text-center">
            Loading audit records…
          </p>
        )}

        {!loading && !error && data && data.items.length === 0 && (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm font-semibold text-[#F1F2F4]">No audit events found</p>
            <p className="text-xs text-[#9B9CAA]">
              {hasFilters
                ? 'No audit records match the selected category, date range, or search term.'
                : 'No administrative audit events have been recorded yet.'}
            </p>
          </div>
        )}

        {!loading && !error && data && data.items.length > 0 && (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#2A2C35] text-[10px] text-[#9B9CAA] uppercase tracking-wider">
                    <th className="pb-3 px-3">Timestamp</th>
                    <th className="pb-3 px-3">Category</th>
                    <th className="pb-3 px-3">Action</th>
                    <th className="pb-3 px-3">Actor</th>
                    <th className="pb-3 px-3">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2A2C35]/60 text-[11px]">
                  {data.items.map((log) => (
                    <tr key={log.id} className="hover:bg-[#111218]/50">
                      <td className="py-3 px-3 font-mono text-[#9B9CAA] whitespace-nowrap">
                        {formatIstTimestamp(log.createdAt)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${
                            CATEGORY_COLORS[log.category] ?? 'text-[#9B9CAA] border-[#343640]'
                          }`}
                        >
                          {CATEGORY_LABELS[log.category] ?? log.category}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <span className="font-bold text-[#F1F2F4] px-2 py-0.5 rounded bg-[#111218] border border-[#2A2C35]">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[#F1F2F4] font-semibold break-all max-w-[12rem]">
                        {log.actor}
                      </td>
                      <td className="py-3 px-3 text-[#9B9CAA] max-w-md break-words">
                        {log.summary}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden space-y-3">
              {data.items.map((log) => (
                <article
                  key={log.id}
                  className="p-3.5 rounded-xl bg-[#111218] border border-[#2A2C35] space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${
                        CATEGORY_COLORS[log.category] ?? 'text-[#9B9CAA] border-[#343640]'
                      }`}
                    >
                      {CATEGORY_LABELS[log.category] ?? log.category}
                    </span>
                    <span className="font-mono text-[10px] text-[#9B9CAA]">
                      {formatIstTimestamp(log.createdAt)}
                    </span>
                  </div>
                  <div className="font-mono font-bold text-[#B6F36A] break-all">{log.action}</div>
                  <div className="text-[#F1F2F4] font-semibold break-all">Actor: {log.actor}</div>
                  <div className="text-[#9B9CAA] break-words">{log.summary}</div>
                </article>
              ))}
            </div>

            {/* Pagination Footer */}
            <div className="pt-3 border-t border-[#2A2C35] flex flex-wrap items-center justify-between gap-3 text-xs text-[#9B9CAA]">
              <span>
                Showing {data.items.length} of {data.pagination.total} matching events · Page{' '}
                {data.pagination.page} of {data.pagination.totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!data.pagination.hasPrev || loading}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#343640] text-[#F1F2F4] hover:border-[#B6F36A] disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={!data.pagination.hasNext || loading}
                  onClick={() => setPage((prev) => prev + 1)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#343640] text-[#F1F2F4] hover:border-[#B6F36A] disabled:opacity-40"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
