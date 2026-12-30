
'use client';

import Link from 'next/link';
import { X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { daysLeft } from '@/lib/billing/plans.mjs';
import { formatDate, type Membership } from '@/lib/billing/types';
import { membershipSnapshot, noMembership, refreshMembership, subscribeMembership } from './membership-store';

function dismissKey(trial: Membership['trial'], ended: boolean) {
  return trial ? `lockdin-banner-dismissed:${trial.title}:${trial.expiresAt}` : ended ? 'lockdin-banner-dismissed:ended' : '';
}

const END_KEY = 'lockdin-trial-end';
const subscribeStorage = (listener: () => void) => {
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
};
const stored = (area: 'local' | 'session', key: string) => {
  try { return (area === 'local' ? localStorage : sessionStorage).getItem(key); } catch { return null; }
};

export function LaunchBanner() {
  const known = useSyncExternalStore(subscribeMembership, membershipSnapshot, noMembership);
  const trial = known?.trial ?? null;
  const [now, setNow] = useState(() => Date.now());
  const [closed, setClosed] = useState('');
  // A trial that ran during this visit and is over now gets one friendly line.
  const hadTrial = useSyncExternalStore(subscribeStorage, () => stored('session', END_KEY), () => null);
  const ended = Boolean(known && !trial && !known.premium && hadTrial);
  const key = dismissKey(trial, ended);
  const dismissed = useSyncExternalStore(subscribeStorage, () => Boolean(key && stored('local', key) === '1'), () => true) || closed === key;
  useEffect(() => {
    if (!trial) return;
    try { sessionStorage.setItem(END_KEY, String(Date.parse(trial.expiresAt))); } catch { /* Private windows may refuse. */ }
  }, [trial]);
  useEffect(() => {
    const onFocus = () => void refreshMembership(30000);
    window.addEventListener('focus', onFocus);
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => { clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, []);
  if ((!trial && !ended) || dismissed) return null;
  const minutes = trial ? Math.ceil((Date.parse(trial.expiresAt) - now) / 60_000) : 0;
  const left = trial ? daysLeft(Date.parse(trial.expiresAt), now) : 0;
  function dismiss() {
    setClosed(key);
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
