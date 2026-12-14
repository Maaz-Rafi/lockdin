'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Swords,
  BookOpen,
  Brain,
  ShieldCheck,
  ArrowRight,
  ScrollText,
  RefreshCw,
  AlertTriangle,
  Sparkles,
  FileText,
  MessageSquareWarning,
} from 'lucide-react';

interface SubjectQuestionBreakdown {
  subjectId: string;
  name: string;
  code: string;
  approvedCount: number;
}

interface AdminOverviewData {
  generatedAt: string;
  window: {
    days: number;
    startIso: string;
    label: string;
  };
  students: {
    approvedTotal: number;
    approvedNewInWindow: number;
    pendingTotal: number;
    restrictedTotal: number;
    totalRegistered: number;
  };
  battles: {
    completed: number | null;
    forfeited: number | null;
    activeOrWaiting: number | null;
  };
  questionBank: {
    available: boolean;
    approved: number | null;
    draft: number | null;
    retired: number | null;
    bySubject: SubjectQuestionBreakdown[];
  };
  operations: {
    publishedSubjects: number;
    publishedResources: number;
    openFeedback: number | null;
    openCommunityReports: number | null;
  };
  availability: {
    battles: 'available' | 'missing_table';
    questionBank: 'available' | 'missing_table';
    feedback: 'available' | 'missing_table';
    communityReports: 'available' | 'missing_table';
  };
  provider: string;
}

async function fetchAdminOverview(signal?: AbortSignal): Promise<AdminOverviewData> {
  const response = await fetch('/api/admin/overview', { cache: 'no-store', signal });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    throw new Error(payload?.error || 'Admin overview statistics could not be loaded.');
  }
  return payload as AdminOverviewData;
}

export default function AdminOverviewPage() {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchAdminOverview());
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Admin overview statistics could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchAdminOverview(controller.signal)
      .then((payload) => {
        if (!controller.signal.aborted) {
          setData(payload);
          setError('');
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(err instanceof Error ? err.message : 'Admin overview statistics could not be loaded.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const updatedLabel = data
    ? new Date(data.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
    : '';

  return (
    <div className="space-y-6">
      {/* Overview Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-[var(--accent)] uppercase tracking-wider mb-1">
            System Overview
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text)] tracking-tight">
            Admin Control Center
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-2)] mt-1">
            Live Supabase-backed overview for curriculum, student access, notes vault, AI question bank, and match rooms.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {updatedLabel && (
            <span className="text-xs text-[var(--text-2)]">Updated {updatedLabel}</span>
          )}
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text)] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Error State — explicitly distinguished from zero */}
      {error && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-[var(--surface)] border border-[var(--danger)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--danger)]"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--danger)]" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="px-3 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--danger)] text-[var(--text)] font-semibold hover:border-[var(--danger)]"
          >
            Try again
          </button>
        </div>
      )}

      {/* 4 Primary Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
            <span>Approved Students</span>
            <Users className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="text-3xl font-black text-[var(--text)] tabular-nums">
            {loading ? '…' : data ? data.students.approvedTotal : '—'}
          </div>
          <div className="text-xs text-[var(--success-text)] font-semibold">
            {loading
              ? 'Loading…'
              : data
                ? `+${data.students.approvedNewInWindow} approved in ${data.window.label}`
                : 'Unavailable'}
          </div>
          {data && (data.students.pendingTotal > 0 || data.students.restrictedTotal > 0) && (
            <div className="text-xs text-[var(--text-2)]">
              {data.students.pendingTotal} pending · {data.students.restrictedTotal} suspended/banned
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
            <span>Completed Battles</span>
            <Swords className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="text-3xl font-black text-[var(--text)] tabular-nums">
            {loading ? '…' : data ? data.battles.completed ?? 'Not installed' : '—'}
          </div>
          <div className="text-xs text-[var(--accent)] font-semibold">
            {loading
              ? 'Loading…'
              : data
                ? data.availability.battles === 'missing_table'
                  ? 'Optional battle module schema not installed'
                  : `${data.battles.forfeited} forfeited · ${data.battles.activeOrWaiting} live/waiting`
                : 'Unavailable'}
          </div>
          <div className="text-xs text-[var(--text-2)]">Finalized 1v1 ranked matches</div>
        </div>

        <div className="p-5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
            <span>Approved Question Bank</span>
            <Brain className="w-4 h-4 text-[var(--danger)]" />
          </div>
          <div className="text-3xl font-black text-[var(--text)] tabular-nums">
            {loading ? '…' : data ? data.questionBank.approved ?? 'Not installed' : '—'}
          </div>
          <div className="text-xs text-[#FBBF24] font-semibold">
            {loading
              ? 'Loading…'
              : data
                ? data.questionBank.available
                  ? `${data.questionBank.draft} drafts awaiting review`
                  : 'Optional question bank schema not installed'
                : 'Unavailable'}
          </div>
          <div className="text-xs text-[var(--text-2)]">
            {data?.questionBank.available ? `${data.questionBank.retired} retired questions` : 'Published battle_bank items'}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[var(--surface)] border border-[var(--line)] space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
            <span>Published Materials</span>
            <FileText className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="text-3xl font-black text-[var(--text)] tabular-nums">
            {loading ? '…' : data ? data.operations.publishedResources : '—'}
          </div>
          <div className="text-xs text-[var(--text-2)] font-semibold">
            {loading
              ? 'Loading…'
              : data
                ? `Across ${data.operations.publishedSubjects} published subjects`
                : 'Unavailable'}
          </div>
          <Link href="/admin/resources" className="inline-block text-xs font-bold text-[var(--accent)] hover:underline">
            Manage materials →
          </Link>
        </div>
      </div>

      {/* 2-Column Bento: Operational Health & Question Breakdown + Quick Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Operational Queues & Approved Questions by Subject */}
        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded-2xl bg-[var(--surface)] border border-[var(--line)] space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--text)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#FBBF24]" />
                  <span>Operational Queues &amp; Student Access</span>
                </h2>
                <p className="text-xs text-[var(--text-2)]">
                  Verified Google sign-in activates free access. Review pending queues and student accounts below.
                </p>
              </div>
              <Link href="/admin/users" className="text-xs text-[var(--accent)] font-bold hover:underline">
                View All Users →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {data?.availability.feedback === 'missing_table' ? (
                <div aria-disabled="true" className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] opacity-70 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
                    <span>Open Feedback</span>
                    <MessageSquareWarning className="w-3.5 h-3.5 text-[#FBBF24]" />
                  </div>
                  <div className="text-sm font-semibold text-[var(--text)]">Not installed</div>
                  <div className="text-xs text-[var(--text-2)]">Feedback module schema is unavailable</div>
                </div>
              ) : <Link
                href="/admin/student-feedback"
                className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--accent)] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
                  <span>Open Feedback</span>
                  <MessageSquareWarning className="w-3.5 h-3.5 text-[#FBBF24]" />
                </div>
                <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">
                  {loading ? '…' : data ? data.operations.openFeedback : '—'}
                </div>
                <div className="text-xs text-[var(--text-2)]">New or in-review reports</div>
              </Link>}

              {data?.availability.communityReports === 'missing_table' ? (
                <div aria-disabled="true" className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] opacity-70 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
                    <span>Community Reports</span>
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                  </div>
                  <div className="text-sm font-semibold text-[var(--text)]">Not installed</div>
                  <div className="text-xs text-[var(--text-2)]">Community reports schema is unavailable</div>
                </div>
              ) : <Link
                href="/admin/community"
                className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--accent)] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
                  <span>Community Reports</span>
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                </div>
                <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">
                  {loading ? '…' : data ? data.operations.openCommunityReports : '—'}
                </div>
                <div className="text-xs text-[var(--text-2)]">Open moderation queue</div>
              </Link>}

              {data?.availability.questionBank === 'missing_table' ? (
                <div aria-disabled="true" className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] opacity-70 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
                    <span>Draft Questions</span>
                    <Brain className="w-3.5 h-3.5 text-[var(--danger)]" />
                  </div>
                  <div className="text-sm font-semibold text-[var(--text)]">Not installed</div>
                  <div className="text-xs text-[var(--text-2)]">Question bank schema is unavailable</div>
                </div>
              ) : <Link
                href="/admin/questions"
                className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--danger)] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
                  <span>Draft Questions</span>
                  <Brain className="w-3.5 h-3.5 text-[var(--danger)]" />
                </div>
                <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">
                  {loading ? '…' : data ? data.questionBank.draft : '—'}
                </div>
                <div className="text-xs text-[var(--text-2)]">Awaiting battle bank approval</div>
              </Link>}
            </div>
          </div>

          {/* Approved Questions by Subject */}
          <div className="p-6 rounded-2xl bg-[var(--surface)] border border-[var(--line)] space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--text)] flex items-center gap-2">
                  <Brain className="w-4 h-4 text-[var(--danger)]" />
                  <span>Approved Questions by Subject</span>
                </h2>
                <p className="text-xs text-[var(--text-2)]">
                  Actual published `battle_bank` counts eligible for Quiz Arena reuse and 1v1 Battle Arena matches.
                </p>
              </div>
              {data?.questionBank.available ? (
                <Link href="/admin/questions" className="text-xs text-[var(--accent)] font-bold hover:underline">
                  Review Bank →
                </Link>
              ) : data?.availability.questionBank === 'missing_table' ? (
                <span className="text-xs text-[var(--text-2)]">Question bank not installed</span>
              ) : null}
            </div>

            {loading ? (
              <p role="status" className="text-xs text-[var(--text-2)]">Loading subject breakdown…</p>
            ) : !data ? (
              <p className="text-xs text-[var(--text-2)]">Subject question counts unavailable.</p>
            ) : !data.questionBank.available ? (
              <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--text-2)]">
                Question bank module schema is not installed in this database.
              </div>
            ) : data.questionBank.bySubject.length === 0 ? (
              <div className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--text-2)]">
                No approved questions yet. Generate and review draft questions in the AI Questions Bank.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {data.questionBank.bySubject.map((subject) => (
                  <div
                    key={subject.subjectId}
                    className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text)] truncate">{subject.name}</div>
                      {subject.code && <div className="text-xs text-[var(--text-2)]">{subject.code}</div>}
                    </div>
                    <span className="shrink-0 px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-xs font-extrabold text-[var(--accent)] tabular-nums">
                      {subject.approvedCount}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Admin Shortcuts */}
        <div className="space-y-4">
          <div className="p-6 rounded-2xl bg-[var(--surface)] border border-[var(--line)] space-y-3">
            <h3 className="font-bold text-sm text-[var(--text)]">Management Quicklinks</h3>
            <div className="space-y-2">
              {data?.availability.questionBank === 'missing_table' ? (
                <div aria-disabled="true" className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex items-center justify-between text-xs text-[var(--text-2)] opacity-70">
                  <div className="flex items-center gap-2.5">
                    <Brain className="w-4 h-4" />
                    <span>Question bank not installed</span>
                  </div>
                </div>
              ) : (
                <Link
                  href="/admin/questions"
                  className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--accent)] flex items-center justify-between text-xs text-[var(--text)] transition-all group"
                >
                  <div className="flex items-center gap-2.5">
                    <Brain className="w-4 h-4 text-[var(--accent)]" />
                    <span>Manage AI Questions Bank</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--text-2)] group-hover:translate-x-1 transition-transform" />
                </Link>
              )}

              <Link
                href="/admin/ai-management"
                className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--accent)] flex items-center justify-between text-xs text-[var(--text)] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                  <span>AI Management &amp; Budgets</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--text-2)] group-hover:translate-x-1 transition-transform" />
              </Link>

              <Link
                href="/admin/subjects"
                className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--accent)] flex items-center justify-between text-xs text-[var(--text)] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-[var(--accent)]" />
                  <span>Curriculum &amp; Syllabus Editor</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--text-2)] group-hover:translate-x-1 transition-transform" />
              </Link>

              <Link
                href="/admin/audit-logs"
                className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] hover:border-[var(--danger)] flex items-center justify-between text-xs text-[var(--text)] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <ScrollText className="w-4 h-4 text-[var(--danger)]" />
                  <span>View Security Audit Logs</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--text-2)] group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
