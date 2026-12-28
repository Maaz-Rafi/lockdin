
'use client';

import Link from 'next/link';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { daysLeft } from '@/lib/billing/plans.mjs';
import { formatDate, type Membership } from '@/lib/billing/types';

function dismissKey(trial: Membership['trial'], ended: boolean) {
  return trial ? `lockdin-banner-dismissed:${trial.title}:${trial.expiresAt}` : ended ? 'lockdin-banner-dismissed:ended' : '';
}

const LAUNCH_CACHE_KEY = 'lockdin-launch-state';
const LAUNCH_REVALIDATE_MS = 30_000;

export function LaunchBanner() {
  const [trial, setTrial] = useState<Membership['trial']>(() => {
    try {
      const cached = sessionStorage.getItem(LAUNCH_CACHE_KEY);
      if (!cached) return null;
      const parsed = JSON.parse(cached);
      return parsed?.trial ?? null;
    } catch {
      return null;
    }
  });
  const [ended, setEnded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState(() => {
    try {
      const cached = sessionStorage.getItem(LAUNCH_CACHE_KEY);
      if (!cached) return false;
      const parsed = JSON.parse(cached);
      const key = dismissKey(parsed?.trial ?? null, false);
      return Boolean(key && localStorage.getItem(key) === '1');
    } catch {
      return false;
    }
  });
  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;
    let lastLoadedAt = 0;
    async function load(force = false) {
      if (document.hidden && !force) return;
      const current = Date.now();
      if (!force && current - lastLoadedAt < LAUNCH_REVALIDATE_MS) return;
      lastLoadedAt = current;
      controller?.abort();
      controller = new AbortController();
      try {
        const response = await fetch('/api/student/membership/state', { cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (!response.ok || !active) return;
        const state = await response.json();
        if (!active) return;
        const stored = Number(sessionStorage.getItem('lockdin-trial-end') ?? 0);
        if (state.trial) sessionStorage.setItem('lockdin-trial-end', String(Date.parse(state.trial.expiresAt)));
        try {
          sessionStorage.setItem(LAUNCH_CACHE_KEY, JSON.stringify({ trial: state.trial ?? null, at: current }));
        } catch { /* Ignore storage restrictions. */ }
        const hasEnded = !state.trial && !state.premium && stored > 0;
        const key = dismissKey(state.trial, hasEnded);
        try {
          setDismissed(Boolean(key && localStorage.getItem(key) === '1'));
        } catch {
          setDismissed(false);
        }
        setTrial(state.trial);
        setEnded(hasEnded);
        setNow(Date.now());
      } catch { /* Membership remains enforced on protected requests. */ }
    }
    try {
      const cached = sessionStorage.getItem(LAUNCH_CACHE_KEY);
      const parsed = cached ? JSON.parse(cached) : null;
      if (parsed?.at && Date.now() - Number(parsed.at) < LAUNCH_REVALIDATE_MS) {
        lastLoadedAt = Number(parsed.at);
      } else {
        void load(true);
      }
    } catch {
      void load(true);
    }
    const onFocus = () => void load(false);
    window.addEventListener('focus', onFocus);
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => { active = false; controller?.abort(); clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, []);
  if ((!trial && !ended) || dismissed) return null;
  const minutes = trial ? Math.ceil((Date.parse(trial.expiresAt) - now) / 60_000) : 0;
  const left = trial ? daysLeft(Date.parse(trial.expiresAt), now) : 0;
  function dismiss() {
    setDismissed(true);
    const key = dismissKey(trial, ended);
    if (!key) return;
    try { localStorage.setItem(key, '1'); } catch { /* Ignore storage restrictions. */ }
  }
  return <div className="relative border-b border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 pr-12 text-sm text-[var(--text)]">
    {trial && minutes > 0 ? <>
      <span className="font-semibold text-[var(--accent-text)]">{trial.title}</span>
      <span> · {trial.description} Ends {formatDate(trial.expiresAt)} ({minutes >= 1440 ? `${left} ${left === 1 ? 'day' : 'days'} left`
        : minutes >= 60 ? Math.ceil(minutes / 60) + ' hours left' : minutes + ' min left'}).</span>
    </> : <span>Launch Trial has ended. Explore prepaid Premium access.</span>}
    {' '}<Link className="font-semibold text-[var(--accent)] hover:underline" href="/premium">Subscription Plans</Link>
    <button
      type="button"
      onClick={dismiss}
      aria-label="Dismiss announcement"
      title="Dismiss"
      className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-xl text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)] transition-colors"
    >
      <X className="h-4 w-4" strokeWidth={1.5} />
    </button>
  </div>;
}
