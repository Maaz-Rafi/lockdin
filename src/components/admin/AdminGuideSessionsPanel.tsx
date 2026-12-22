'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Play, RefreshCw, ShieldAlert, Trash2, X } from 'lucide-react';
import { useAdminSemester } from './AdminSemesterContext';

interface ReadinessRow {
  subjectId: string;
  code: string;
  name: string;
  nearestExamName: string | null;
  daysUntilExam: number | null;
  unitsCount: number;
  materialsCount: number;
  topicsCount: number;
  approvedQuestionsCount: number;
  preparedItemsCount: number;
  draftItemsWaiting: number;
  modeStatus: 'Prepared' | 'Live-from-materials';
  missingWarnings: string[];
}

interface ContentItemRow {
  id: string;
  subject_id: string;
  item_kind: string;
  title: string;
  content: string;
  status: 'draft' | 'approved' | 'rejected';
}

export function AdminGuideSessionsPanel({
  onNotice,
  onError,
}: {
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const { matchesSubject } = useAdminSemester();
  const [readiness, setReadiness] = useState<ReadinessRow[]>([]);
  const [contentItems, setContentItems] = useState<ContentItemRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busySubject, setBusySubject] = useState<string | null>(null);

  const [sessionSettings, setSessionSettings] = useState({
    mastery_threshold: 80,
    daily_free_limit: 2,
    break_interval_minutes: 25,
    hint_ladder_enabled: true,
    hinglish_default: false,
    kill_switch_sessions: false,
    kill_switch_sample_papers: false,
    kill_switch_share_cards: false,
  });

  const [qualitySummary, setQualitySummary] = useState<{
    totalSessions: number;
    activeSessions: number;
    pausedForDay: number;
    completedSessions: number;
    expiredCount: number;
    completionRate: number;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [readyRes, jobsRes, settingsRes, qualityRes] = await Promise.all([
        fetch('/api/admin/guide/subjects/readiness', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/guide/content/jobs', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/guide/session-settings', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
        fetch('/api/admin/guide/sessions/quality', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      ]);
      if (readyRes?.subjects) setReadiness(readyRes.subjects);
      if (jobsRes?.items) setContentItems(jobsRes.items);
      if (settingsRes?.settings) {
        setSessionSettings({
          mastery_threshold: Number(settingsRes.settings.mastery_threshold ?? 80),
          daily_free_limit: Number(settingsRes.settings.daily_free_limit ?? 2),
          break_interval_minutes: Number(settingsRes.settings.break_interval_minutes ?? 25),
          hint_ladder_enabled: Boolean(settingsRes.settings.hint_ladder_enabled ?? true),
          hinglish_default: Boolean(settingsRes.settings.hinglish_default),
          kill_switch_sessions: Boolean(settingsRes.settings.kill_switch_sessions),
          kill_switch_sample_papers: Boolean(settingsRes.settings.kill_switch_sample_papers),
          kill_switch_share_cards: Boolean(settingsRes.settings.kill_switch_share_cards),
        });
      }
      if (qualityRes?.summary) setQualitySummary(qualityRes.summary);
    } catch {
      onError('Could not load session control center state.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadAll(), 0);
    return () => window.clearTimeout(t);
  }, [loadAll]);

  const prepareSubject = async (subjectId: string) => {
    setBusySubject(subjectId);
    try {
      const res = await fetch('/api/admin/guide/content/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subjectId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Preparation failed');
      onNotice(`Generated ${json.itemsGenerated} draft study blocks cleanly.`);
      await loadAll();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Preparation failed');
    } finally {
      setBusySubject(null);
    }
  };

  const reviewItem = async (id: string, decision: 'approve' | 'reject') => {
    const res = await fetch(`/api/admin/guide/content/${encodeURIComponent(id)}/${decision}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      onNotice(decision === 'approve' ? 'Content published to students.' : 'Draft rejected.');
      await loadAll();
    } else {
      onError('Review action failed.');
    }
  };

  const saveSessionSettings = async () => {
    const res = await fetch('/api/admin/guide/session-settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sessionSettings),
    });
    if (res.ok) onNotice('Lockie Session configuration saved cleanly.');
    else onError('Failed to save session settings.');
  };

  const purgeExpired = async () => {
    const res = await fetch('/api/admin/guide/sessions/quality', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'purge_expired' }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) {
      onNotice(`Purged ${json.purged ?? 0} expired session(s) (>90 days).`);
      await loadAll();
    }
  };

  const drafts = contentItems.filter((c) => c.status === 'draft' && matchesSubject(c.subject_id));
  const filteredReadiness = readiness.filter((r) => matchesSubject(r.subjectId));

  return (
    <div className="space-y-6">
      {/* Subject Readiness Leaderboard */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">Subject Readiness & Preparation Pipeline</h2>
            <p className="text-xs text-[var(--text-2)]">
              Ordered by nearest upcoming exam. Subjects without official drafts still run automatically via Live-from-materials.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="space-y-2.5">
          {filteredReadiness.map((row) => (
            <div
              key={row.subjectId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-[var(--text)]">
                    {row.code} · {row.name}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      row.modeStatus === 'Prepared'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'bg-[var(--accent-soft)] text-[var(--amber-soft-text)]'
                    }`}
                  >
                    {row.modeStatus}
                  </span>
                  {row.daysUntilExam !== null && (
                    <span className="text-xs text-[var(--text-2)]">
                      {row.nearestExamName} in {row.daysUntilExam}d
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-2)]">
                  {row.unitsCount} chapters · {row.materialsCount} files · {row.approvedQuestionsCount} bank questions ·{' '}
                  {row.preparedItemsCount} approved items ({row.draftItemsWaiting} drafts waiting)
                </p>
                {row.missingWarnings.length > 0 && (
                  <p className="inline-flex items-center gap-1 text-xs text-[var(--warning)]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {row.missingWarnings.join(' · ')}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={busySubject === row.subjectId}
                onClick={() => void prepareSubject(row.subjectId)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-bold text-[#202B36] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {busySubject === row.subjectId ? 'Preparing...' : 'Prepare content drafts'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Draft Content Approval Queue */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text)]">
            Prepared Content Review Queue ({drafts.length} drafts awaiting approval)
          </h3>
          {drafts.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                for (const d of drafts.slice(0, 10)) {
                  await reviewItem(d.id, 'approve');
                }
              }}
              className="rounded-xl border border-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)]"
            >
              Approve batch ({Math.min(10, drafts.length)})
            </button>
          )}
        </div>
        {drafts.length === 0 ? (
          <p className="text-xs text-[var(--text-2)]">No unapproved Lockie Session drafts pending review.</p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {drafts.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
              >
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase text-[var(--accent-text)]">
                    {item.item_kind}
                  </span>
                  <p className="text-xs font-semibold text-[var(--text)]">{item.title}</p>
                  <p className="mt-0.5 text-xs text-[var(--text-2)] line-clamp-2">{item.content}</p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void reviewItem(item.id, 'approve')}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--on-accent)]"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void reviewItem(item.id, 'reject')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--danger)]"
                  >
                    <X className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Session Settings & Kill Switches */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--text)]">Session Rules & Kill Switches</h3>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--text-2)]">Mastery %</span>
              <input
                type="number"
                min={50}
                max={100}
                value={sessionSettings.mastery_threshold}
                onChange={(e) =>
                  setSessionSettings((s) => ({ ...s, mastery_threshold: Number(e.target.value) || 80 }))
                }
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-2)]">Free / day</span>
              <input
                type="number"
                min={0}
                max={20}
                value={sessionSettings.daily_free_limit}
                onChange={(e) =>
                  setSessionSettings((s) => ({ ...s, daily_free_limit: Number(e.target.value) || 0 }))
                }
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--text-2)]">Break (min)</span>
              <input
                type="number"
                min={10}
                max={90}
                value={sessionSettings.break_interval_minutes}
                onChange={(e) =>
                  setSessionSettings((s) => ({ ...s, break_interval_minutes: Number(e.target.value) || 25 }))
                }
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5"
              />
            </label>
          </div>

          <div className="space-y-2 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={sessionSettings.hinglish_default}
                onChange={(e) => setSessionSettings((s) => ({ ...s, hinglish_default: e.target.checked }))}
              />
              <span>Enable light Hinglish by default</span>
            </label>
            <label className="flex items-center gap-2 text-[var(--danger)] font-medium">
              <input
                type="checkbox"
                checked={sessionSettings.kill_switch_sessions}
                onChange={(e) => setSessionSettings((s) => ({ ...s, kill_switch_sessions: e.target.checked }))}
              />
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Emergency kill switch: Pause Lockie Sessions</span>
            </label>
            <label className="flex items-center gap-2 text-[var(--danger)] font-medium">
              <input
                type="checkbox"
                checked={sessionSettings.kill_switch_sample_papers}
                onChange={(e) => setSessionSettings((s) => ({ ...s, kill_switch_sample_papers: e.target.checked }))}
              />
              <span>Kill switch: Pause Timed Sample Papers</span>
            </label>
            <label className="flex items-center gap-2 text-[var(--danger)] font-medium">
              <input
                type="checkbox"
                checked={sessionSettings.kill_switch_share_cards}
                onChange={(e) => setSessionSettings((s) => ({ ...s, kill_switch_share_cards: e.target.checked }))}
              />
              <span>Kill switch: Pause Share Cards</span>
            </label>
          </div>

          <button
            type="button"
            onClick={() => void saveSessionSettings()}
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--on-accent)]"
          >
            Save session rules
          </button>
        </section>

        {/* Session Metrics & 90-Day Purge */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--text)]">Session Metrics &amp; 90-Day Privacy Retention</h3>
          {qualitySummary ? (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <div className="text-[var(--text-2)]">Total sessions</div>
                <div className="font-mono text-base font-bold text-[var(--text)]">{qualitySummary.totalSessions}</div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <div className="text-[var(--text-2)]">Completion rate</div>
                <div className="font-mono text-base font-bold text-[var(--text)]">{qualitySummary.completionRate}%</div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <div className="text-[var(--text-2)]">Active / paused</div>
                <div className="font-mono text-base font-bold text-[var(--text)]">
                  {qualitySummary.activeSessions} / {qualitySummary.pausedForDay}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <div className="text-[var(--text-2)]">Expired (&gt;90d)</div>
                <div className="font-mono text-base font-bold text-[var(--text)]">{qualitySummary.expiredCount}</div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-2)]">Loading session stats...</p>
          )}
          <button
            type="button"
            onClick={() => void purgeExpired()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Purge expired sessions now
          </button>
        </section>
      </div>
    </div>
  );
}
