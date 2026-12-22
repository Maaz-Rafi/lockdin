'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Clock, Shield, Users, X } from 'lucide-react';

interface NudgeDelivery {
  id: string;
  title: string;
  body: string;
  action_href: string;
}

interface BatchInsightsPayload {
  cohortSize: number;
  thresholdMet: boolean;
  minThreshold: number;
  sentences: string[];
  privacyMessage: string;
}

export function NudgeAndInsightsPanel() {
  const [optedIn, setOptedIn] = useState(false);
  const [nudges, setNudges] = useState<NudgeDelivery[]>([]);
  const [insights, setInsights] = useState<BatchInsightsPayload | null>(null);
  const [savingPref, setSavingPref] = useState(false);

  const load = useCallback(async () => {
    try {
      const [nudgeRes, insightRes] = await Promise.all([
        fetch('/api/guide/notifications/preferences').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/guide/batch-insights').then((r) => (r.ok ? r.json() : null)),
      ]);
      if (nudgeRes?.preferences) {
        setOptedIn(Boolean(nudgeRes.preferences.opted_in));
        setNudges(nudgeRes.nudges ?? []);
      }
      if (insightRes) {
        setInsights(insightRes);
      }
    } catch {
      // Non-blocking secondary panel
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const toggleOptIn = async (next: boolean) => {
    setSavingPref(true);
    try {
      const res = await fetch('/api/guide/notifications/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ opted_in: next }),
      });
      if (res.ok) {
        setOptedIn(next);
        await load();
      }
    } finally {
      setSavingPref(false);
    }
  };

  const actOnNudge = async (id: string, action: 'dismiss' | 'snooze') => {
    await fetch('/api/guide/notifications/snooze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action, hours: 3 }),
    });
    setNudges((prev) => prev.filter((n) => n.id !== id));
  };

  return (
    <section aria-label="Study reminders and batch insights" className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell size={16} className="text-[var(--accent-text)]" />
            <h2 className="text-sm font-bold text-[var(--text)]">Personal Study Nudges</h2>
          </div>
          <label className="inline-flex min-h-11 items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer">
            <input
              type="checkbox"
              checked={optedIn}
              disabled={savingPref}
              onChange={(e) => void toggleOptIn(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>{optedIn ? 'Enabled' : 'Opt in'}</span>
          </label>
        </div>
        <p className="text-xs text-[var(--text-2)]">
          Gentle reminders based on your plan (respects 10 PM–7 AM IST quiet hours and live exam windows).
        </p>

        {nudges.map((n) => (
          <div key={n.id} className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[var(--text)]">{n.title}</p>
                <p className="text-xs text-[var(--text-2)]">{n.body}</p>
              </div>
              <button
                type="button"
                aria-label="Dismiss reminder"
                onClick={() => void actOnNudge(n.id, 'dismiss')}
                className="grid min-h-10 min-w-10 place-items-center rounded-lg text-[var(--text-2)]"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <Link href={n.action_href} className="text-xs font-semibold text-[var(--accent-text)] underline">
                Open now
              </Link>
              <button
                type="button"
                onClick={() => void actOnNudge(n.id, 'snooze')}
                className="inline-flex items-center gap-1 text-xs text-[var(--text-2)]"
              >
                <Clock size={12} /> Snooze 3h
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-[var(--accent-text)]" />
            <h2 className="text-sm font-bold text-[var(--text)]">Batch Insights</h2>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-[var(--text-2)]">
            <Shield size={12} /> Privacy-first
          </span>
        </div>

        {!insights || !insights.thresholdMet ? (
          <p className="text-xs text-[var(--text-2)]">
            {insights?.privacyMessage || 'Batch insights will appear when enough students have contributed.'}
          </p>
        ) : insights.sentences.length === 0 ? (
          <p className="text-xs text-[var(--text-2)]">
            Cohort trends will appear as more topics cross the minimum anonymity threshold.
          </p>
        ) : (
          <ul className="space-y-1.5 text-xs text-[var(--text)]">
            {insights.sentences.map((s, idx) => (
              <li key={idx}>• {s}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
