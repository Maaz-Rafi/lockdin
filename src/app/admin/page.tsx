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
          <div className="text-xs font-bold text-[#A78BFA] uppercase tracking-wider mb-1">
            System Overview
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Admin Control Center
          </h1>
          <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
            Live Supabase-backed overview for curriculum, student access, notes vault, AI question bank, and match rooms.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {updatedLabel && (
            <span className="text-[11px] text-[#9B9CAA]">Updated {updatedLabel}</span>
          )}
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-semibold text-[#F1F2F4] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Error State - explicitly distinguished from zero */}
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
            onClick={() => void refresh()}
            className="px-3 py-1.5 rounded-lg bg-[#111218] border border-[#FF826C]/40 text-[#F1F2F4] font-semibold hover:border-[#FF826C]"
          >
            Try again
          </button>
        </div>
      )}

      {/* 4 Primary Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
            <span>Approved Students</span>
            <Users className="w-4 h-4 text-[#B6F36A]" />
          </div>
          <div className="text-3xl font-black text-[#F1F2F4] tabular-nums">
            {loading ? '…' : data ? data.students.approvedTotal : '--'}
          </div>
          <div className="text-[11px] text-[#4ADE80] font-semibold">
            {loading
              ? 'Loading…'
              : data
                ? `+${data.students.approvedNewInWindow} approved in ${data.window.label}`
                : 'Unavailable'}
          </div>
          {data && (data.students.pendingTotal > 0 || data.students.restrictedTotal > 0) && (
            <div className="text-[10px] text-[#9B9CAA]">
              {data.students.pendingTotal} pending · {data.students.restrictedTotal} suspended/banned
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
            <span>Completed Battles</span>
            <Swords className="w-4 h-4 text-[#A78BFA]" />
          </div>
          <div className="text-3xl font-black text-[#F1F2F4] tabular-nums">
            {loading ? '…' : data ? data.battles.completed ?? 'Not installed' : '--'}
          </div>
          <div className="text-[11px] text-[#B6F36A] font-semibold">
            {loading
              ? 'Loading…'
              : data
                ? data.availability.battles === 'missing_table'
                  ? 'Optional battle module schema not installed'
                  : `${data.battles.forfeited} forfeited · ${data.battles.activeOrWaiting} live/waiting`
                : 'Unavailable'}
          </div>
          <div className="text-[10px] text-[#9B9CAA]">Finalized 1v1 ranked matches</div>
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
            <span>Approved Question Bank</span>
            <Brain className="w-4 h-4 text-[#FF826C]" />
          </div>
          <div className="text-3xl font-black text-[#F1F2F4] tabular-nums">
            {loading ? '…' : data ? data.questionBank.approved ?? 'Not installed' : '--'}
          </div>
          <div className="text-[11px] text-[#FBBF24] font-semibold">
            {loading
              ? 'Loading…'
              : data
                ? data.questionBank.available
                  ? `${data.questionBank.draft} drafts awaiting review`
                  : 'Optional question bank schema not installed'
                : 'Unavailable'}
          </div>
          <div className="text-[10px] text-[#9B9CAA]">
            {data?.questionBank.available ? `${data.questionBank.retired} retired questions` : 'Published battle_bank items'}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-2">
          <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
            <span>Published Materials</span>
            <FileText className="w-4 h-4 text-[#B6F36A]" />
          </div>
          <div className="text-3xl font-black text-[#F1F2F4] tabular-nums">
            {loading ? '…' : data ? data.operations.publishedResources : '--'}
          </div>
          <div className="text-[11px] text-[#9B9CAA] font-semibold">
            {loading
              ? 'Loading…'
              : data
                ? `Across ${data.operations.publishedSubjects} published subjects`
                : 'Unavailable'}
          </div>
          <Link href="/admin/resources" className="inline-block text-[11px] font-bold text-[#B6F36A] hover:underline">
            Manage materials →
          </Link>
        </div>
      </div>

      {/* 2-Column Bento: Operational Health & Question Breakdown + Quick Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Operational Queues & Approved Questions by Subject */}
        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#F1F2F4] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#FBBF24]" />
                  <span>Operational Queues &amp; Student Access</span>
                </h2>
                <p className="text-xs text-[#9B9CAA]">
                  Verified Google sign-in activates free access. Review pending queues and student accounts below.
                </p>
              </div>
              <Link href="/admin/users" className="text-xs text-[#A78BFA] font-bold hover:underline">
                View All Users →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {data?.availability.feedback === 'missing_table' ? (
                <div aria-disabled="true" className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] opacity-70 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
                    <span>Open Feedback</span>
                    <MessageSquareWarning className="w-3.5 h-3.5 text-[#FBBF24]" />
                  </div>
                  <div className="text-sm font-semibold text-[#F1F2F4]">Not installed</div>
                  <div className="text-[10px] text-[#9B9CAA]">Feedback module schema is unavailable</div>
                </div>
              ) : <Link
                href="/admin/student-feedback"
                className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
                  <span>Open Feedback</span>
                  <MessageSquareWarning className="w-3.5 h-3.5 text-[#FBBF24]" />
                </div>
                <div className="text-2xl font-extrabold text-[#F1F2F4] tabular-nums">
                  {loading ? '…' : data ? data.operations.openFeedback : '--'}
                </div>
                <div className="text-[10px] text-[#9B9CAA]">New or in-review reports</div>
              </Link>}

              {data?.availability.communityReports === 'missing_table' ? (
                <div aria-disabled="true" className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] opacity-70 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
                    <span>Community Reports</span>
                    <ShieldCheck className="w-3.5 h-3.5 text-[#A78BFA]" />
                  </div>
                  <div className="text-sm font-semibold text-[#F1F2F4]">Not installed</div>
                  <div className="text-[10px] text-[#9B9CAA]">Community reports schema is unavailable</div>
                </div>
              ) : <Link
                href="/admin/community"
                className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
                  <span>Community Reports</span>
                  <ShieldCheck className="w-3.5 h-3.5 text-[#A78BFA]" />
                </div>
                <div className="text-2xl font-extrabold text-[#F1F2F4] tabular-nums">
                  {loading ? '…' : data ? data.operations.openCommunityReports : '--'}
                </div>
                <div className="text-[10px] text-[#9B9CAA]">Open moderation queue</div>
              </Link>}

              {data?.availability.questionBank === 'missing_table' ? (
                <div aria-disabled="true" className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] opacity-70 space-y-1">
                  <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
                    <span>Draft Questions</span>
                    <Brain className="w-3.5 h-3.5 text-[#FF826C]" />
                  </div>
                  <div className="text-sm font-semibold text-[#F1F2F4]">Not installed</div>
                  <div className="text-[10px] text-[#9B9CAA]">Question bank schema is unavailable</div>
                </div>
              ) : <Link
                href="/admin/questions"
                className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#FF826C] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between text-xs text-[#9B9CAA]">
                  <span>Draft Questions</span>
                  <Brain className="w-3.5 h-3.5 text-[#FF826C]" />
                </div>
                <div className="text-2xl font-extrabold text-[#F1F2F4] tabular-nums">
                  {loading ? '…' : data ? data.questionBank.draft : '--'}
                </div>
                <div className="text-[10px] text-[#9B9CAA]">Awaiting battle bank approval</div>
              </Link>}
            </div>
          </div>

          {/* Approved Questions by Subject */}
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#F1F2F4] flex items-center gap-2">
                  <Brain className="w-4 h-4 text-[#FF826C]" />
                  <span>Approved Questions by Subject</span>
                </h2>
                <p className="text-xs text-[#9B9CAA]">
                  Actual published `battle_bank` counts eligible for Quiz Arena reuse and 1v1 Battle Arena matches.
                </p>
              </div>
              {data?.questionBank.available ? (
                <Link href="/admin/questions" className="text-xs text-[#B6F36A] font-bold hover:underline">
                  Review Bank →
                </Link>
              ) : data?.availability.questionBank === 'missing_table' ? (
                <span className="text-xs text-[#9B9CAA]">Question bank not installed</span>
              ) : null}
            </div>

            {loading ? (
              <p role="status" className="text-xs text-[#9B9CAA]">Loading subject breakdown…</p>
            ) : !data ? (
              <p className="text-xs text-[#9B9CAA]">Subject question counts unavailable.</p>
            ) : !data.questionBank.available ? (
              <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#9B9CAA]">
                Question bank module schema is not installed in this database.
              </div>
            ) : data.questionBank.bySubject.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#9B9CAA]">
                No approved questions yet. Generate and review draft questions in the AI Questions Bank.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {data.questionBank.bySubject.map((subject) => (
                  <div
                    key={subject.subjectId}
                    className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F1F2F4] truncate">{subject.name}</div>
                      {subject.code && <div className="text-[10px] text-[#9B9CAA]">{subject.code}</div>}
                    </div>
                    <span className="shrink-0 px-2.5 py-1 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-xs font-extrabold text-[#B6F36A] tabular-nums">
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
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3">
            <h3 className="font-bold text-sm text-[#F1F2F4]">Management Quicklinks</h3>
            <div className="space-y-2">
              {data?.availability.questionBank === 'missing_table' ? (
                <div aria-disabled="true" className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between text-xs text-[#9B9CAA] opacity-70">
                  <div className="flex items-center gap-2.5">
                    <Brain className="w-4 h-4" />
                    <span>Question bank not installed</span>
                  </div>
                </div>
              ) : (
                <Link
                  href="/admin/questions"
                  className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] flex items-center justify-between text-xs text-[#F1F2F4] transition-all group"
                >
                  <div className="flex items-center gap-2.5">
                    <Brain className="w-4 h-4 text-[#B6F36A]" />
                    <span>Manage AI Questions Bank</span>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#9B9CAA] group-hover:translate-x-1 transition-transform" />
                </Link>
              )}

              <Link
                href="/admin/ai-management"
                className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] flex items-center justify-between text-xs text-[#F1F2F4] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#B6F36A]" />
                  <span>AI Management &amp; Budgets</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#9B9CAA] group-hover:translate-x-1 transition-transform" />
              </Link>

              <Link
                href="/admin/subjects"
                className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] flex items-center justify-between text-xs text-[#F1F2F4] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-[#A78BFA]" />
                  <span>Curriculum &amp; Syllabus Editor</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#9B9CAA] group-hover:translate-x-1 transition-transform" />
              </Link>

              <Link
                href="/admin/audit-logs"
                className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#FF826C] flex items-center justify-between text-xs text-[#F1F2F4] transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <ScrollText className="w-4 h-4 text-[#FF826C]" />
                  <span>View Security Audit Logs</span>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#9B9CAA] group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
