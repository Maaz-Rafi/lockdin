'use client';

import { useEffect, useState } from 'react';

type Usage = {
  tier: string;
  mode: 'shadow' | 'enforced' | 'unavailable';
  resetAt: string | null;
  usage: Record<string, number>;
  targets: Record<string, number>;
  allowanceUsedPct?: number;
};

const titles: Record<string, string> = {
  study: 'Study Companion & Lockie AI',
  rescue: 'Mock exam evaluations',
  quiz: 'Quiz Arena',
  battle: 'Battle Arena',
};

export function AIUsage() {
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
  const values = Object.entries(data.targets);
  return (
    <details className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold">My AI study allowance</summary>
      <p className="mt-2 text-[var(--text-2)]">
        {data.mode === 'unavailable'
          ? 'Upgrade to LOCKD+ to unlock unlimited AI Tutor & Quiz generation.'
          : data.mode === 'shadow'
            ? 'Preview allowance targets. Standard study access is active.'
            : 'Completed AI operations count toward your periodic allowance.'}
      </p>
      {!!values.length && (
        <ul className="mt-2 space-y-1.5">
          {values.map(([feature, target]) => {
            const used = data.usage[feature] ?? 0;
            const requestPct = target > 0 ? Math.min(100, Math.round((used / target) * 100)) : 0;
            const pct = typeof data.allowanceUsedPct === 'number' ? Math.max(requestPct, data.allowanceUsedPct) : requestPct;
            return (
              <li key={feature} className="space-y-1">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span>{titles[feature] ?? feature}</span>
                  <span className="font-mono text-xs text-[var(--text-2)]">
                    {used} of {target} completed
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!values.length && <p className="mt-2">Your current study tier allowances apply.</p>}
      {data.resetAt && !!values.length && (
        <p className="mt-2 text-xs text-[var(--text-2)]">
          Resets {new Date(data.resetAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.
        </p>
      )}
    </details>
  );
}
