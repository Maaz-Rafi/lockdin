
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatDate, type Membership } from '@/lib/billing/types';

export function LaunchBanner() {
  const [trial, setTrial] = useState<Membership['trial']>(null);
  const [ended, setEnded] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;
    async function load() {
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
        setTrial(state.trial);
        setEnded(!state.trial && !state.premium && stored > 0);
        setNow(Date.now());
      } catch { /* Membership remains enforced on protected requests. */ }
    }
    void load();
    window.addEventListener('focus', load);
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => { active = false; controller?.abort(); clearInterval(timer); window.removeEventListener('focus', load); };
  }, []);
  if (!trial && !ended) return null;
  const minutes = trial ? Math.ceil((Date.parse(trial.expiresAt) - now) / 60_000) : 0;
  return <div className="border-b border-[#2A2C35] bg-[#1D1F26] px-4 py-2 text-sm text-[#F1F2F4]">
    {trial && minutes > 0 ? <>
      <span className="font-semibold text-[#B6F36A]">{trial.title}</span>
      <span> · {trial.description} Ends {formatDate(trial.expiresAt)} ({minutes >= 1440 ? Math.ceil(minutes / 1440) + ' days left'
        : minutes >= 60 ? Math.ceil(minutes / 60) + ' hours left' : minutes + ' min left'}).</span>
    </> : <span>Launch Trial has ended. Explore prepaid Premium access.</span>}
    {' '}<Link className="font-semibold text-[#B6F36A] hover:underline" href="/premium">Subscription Plans</Link>
  </div>;
}
