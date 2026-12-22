'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useStudent } from '@/components/auth/StudentProvider';
import { learningRequest } from './use-learning';

export function DailyFocus({ hidden }: { hidden: boolean }) {
  const { profile } = useStudent();
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (hidden) return;
    let active: AbortController | undefined;
    const load = () => {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      void learningRequest('/api/student/focus', { signal: controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) {
            setProgress(data);
            setError(false);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setError(true);
        });
    };
    const visible = () => {
      if (!document.hidden) load();
    };
    load();
    window.addEventListener('focus', load);
    window.addEventListener('chapter-progress-saved', load);
    window.addEventListener('lockdin-progress-updated', load);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active?.abort();
      window.removeEventListener('focus', load);
      window.removeEventListener('chapter-progress-saved', load);
      window.removeEventListener('lockdin-progress-updated', load);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [hidden, profile.id, profile.semester]);

  const percent = progress?.total ? Math.round((progress.completed * 100) / progress.total) : 0;
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <Link
      href="/subjects"
      hidden={hidden}
      className="mx-3 mb-3 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3 transition-colors hover:border-[var(--line-strong)]"
    >
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
        <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-90" aria-hidden="true">
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            stroke="var(--line)"
            strokeWidth="3.5"
          />
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            stroke="var(--progress)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="sr-only">Semester chapter completion: {percent}%</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text)]">Daily Focus</span>
          <span className="font-mono text-xs font-medium tabular-nums text-[var(--accent-text)]">
            {percent}%
          </span>
        </div>
        {error ? (
          <p className="text-xs text-[var(--text-3)]">Progress unavailable</p>
        ) : progress?.total ? (
          <p className="text-xs tabular-nums text-[var(--text-2)] truncate">
            {progress.completed}/{progress.total} chapters
          </p>
        ) : (
          <p className="text-xs text-[var(--text-3)] truncate">
            {progress ? 'No chapters yet' : 'Loading…'}
          </p>
        )}
      </div>
    </Link>
  );
}
