'use client';

import { useEffect, useState } from 'react';

type Usage = {
  tier: string;
  mode: 'shadow' | 'enforced' | 'unavailable';
  resetAt: string | null;
  usage: Record<string, number>;
  targets: Record<string, number>;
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
        <ul className="mt-2 space-y-1">
          {values.map(([feature, target]) => (
            <li key={feature}>
              {titles[feature] ?? feature} · {data.usage[feature] ?? 0} of {target} completed
            </li>
          ))}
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
