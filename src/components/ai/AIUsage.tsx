'use client';

import { useEffect, useState } from 'react';

type Usage = {
  tier: string;
  mode: 'shadow' | 'enforced' | 'unavailable';
  resetAt: string | null;
  allowanceUsedPct?: number;
};

export function AIUsage({ open = false }: { open?: boolean }) {
  const [data, setData] = useState<Usage | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      void fetch('/api/student/ai-usage', { cache: 'no-store', signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then(setData)
        .catch(() => {});
    load();
    window.addEventListener('focus', load);
    return () => {
      controller.abort();
      window.removeEventListener('focus', load);
    };
  }, []);

  if (!data) return null;
  const pct = Math.max(0, Math.min(100, data.allowanceUsedPct ?? 0));
  return (
    <details open={open} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold">My AI study allowance</summary>
      {data.mode === 'unavailable' ? (
        <p className="mt-2 text-[var(--text-2)]">Upgrade to LOCKD+ to unlock the AI tutor and quiz generation.</p>
      ) : (
        <div className="mt-2 space-y-2">
          <div className="flex items-center justify-between gap-2 tabular-nums">
            <span>Used this month</span>
            <span className="font-mono text-xs text-[var(--text-2)]">{pct}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="AI allowance used this month"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]"
          >
            <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[var(--text-2)]">
            Lockie sessions and AI tools are unlimited until this bar is full. After that, Lockie keeps teaching from
            your notes until it resets.
          </p>
          {data.resetAt && (
            <p className="text-xs text-[var(--text-2)]">
              Resets {new Date(data.resetAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.
            </p>
          )}
        </div>
      )}
    </details>
  );
}
