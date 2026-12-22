'use client';

import React, { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Check, LockOpen, X } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { useStudent } from '@/components/auth/StudentProvider';
import { formatDate, type Membership } from '@/lib/billing/types';

export type MembershipTier = 'free' | 'launch' | 'premium';

interface MembershipIdentityValue {
  tier: MembershipTier;
  trial: Membership['trial'];
  loaded: boolean;
}

const MembershipIdentityContext = createContext<MembershipIdentityValue>({
  tier: 'free',
  trial: null,
  loaded: false,
});

const STATE_CACHE_KEY = 'lockdin-membership-tier-cache';

const noSubscription = () => () => {};
const readCache = () => {
  try {
    return sessionStorage.getItem(STATE_CACHE_KEY);
  } catch {
    return null;
  }
};

function fromCache(raw: string | null): MembershipIdentityValue {
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed) return { tier: 'free', trial: null, loaded: false };
    const tier: MembershipTier = parsed.trial ? 'launch' : parsed.premium ? 'premium' : 'free';
    return { tier, trial: parsed.trial ?? null, loaded: true };
  } catch {
    return { tier: 'free', trial: null, loaded: false };
  }
}

export function MembershipIdentityProvider({ children }: { children: React.ReactNode }) {
  const [fetched, setState] = useState<MembershipIdentityValue | null>(null);
  // The server cannot see the browser's cache, so it is only used once the page has hydrated.
  const cached = useSyncExternalStore(noSubscription, readCache, () => null);
  const state = useMemo(() => fetched ?? fromCache(cached), [fetched, cached]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void fetch('/api/student/membership/state', {
      cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    })
      .then(async (res) => {
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        try {
          sessionStorage.setItem(STATE_CACHE_KEY, JSON.stringify({ trial: data.trial ?? null, premium: Boolean(data.premium) }));
        } catch {
          // Ignore storage errors.
        }
        const tier: MembershipTier = data.trial ? 'launch' : data.premium ? 'premium' : 'free';
        setState({ tier, trial: data.trial ?? null, loaded: true });
      })
      .catch(() => {
        // Authoritative entitlement checks remain enforced on the server.
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  return (
    <MembershipIdentityContext.Provider value={state}>
      {children}
    </MembershipIdentityContext.Provider>
  );
}

export function useMembershipTier() {
  return useContext(MembershipIdentityContext);
}

const UNLOCK_ROWS = [
  'Premium LOCKD.IN chapter notes & summary packs',
  'Last-Night Rescue Kit & written mock exams',
  'Full Quiz Arena & Battle Arena access',
];

export function UnlockOverlay() {
  const { profile } = useStudent();
  const { tier, trial, loaded } = useMembershipTier();
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [visibleRows, setVisibleRows] = useState(0);

  useEffect(() => {
    if (!loaded || tier === 'free') return;
    const key = `lockdin-unlock-seen:${profile.id}:${tier}`;
    try {
      if (localStorage.getItem(key) === '1') return;
      localStorage.setItem(key, '1');
    } catch {
      return;
    }
    const startTimer = window.setTimeout(() => {
      setOpen(true);
      if (reducedMotion) {
        setStage(3);
        setVisibleRows(UNLOCK_ROWS.length);
      } else {
        setStage(1);
      }
    }, 0);
    return () => window.clearTimeout(startTimer);
  }, [loaded, tier, profile.id, reducedMotion]);

  useEffect(() => {
    if (!open || reducedMotion) return;
    const t1 = window.setTimeout(() => setStage(2), 300);
    const t2 = window.setTimeout(() => setStage(3), 800);
    const t3 = window.setTimeout(() => setVisibleRows(1), 1100);
    const t4 = window.setTimeout(() => setVisibleRows(2), 1240);
    const t5 = window.setTimeout(() => setVisibleRows(3), 1380);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.clearTimeout(t5);
    };
  }, [open, reducedMotion]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open || tier === 'free') return null;

  const headline =
    tier === 'launch'
      ? `You're in. Launch Pass is on until ${trial?.expiresAt ? formatDate(trial.expiresAt) : '1 Jan'}.`
      : "You're in. LOCKD+ is on.";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Membership unlocked"
      style={{ backgroundColor: 'color-mix(in srgb, var(--bg) 92%, transparent)' }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center shadow-2xl space-y-5">
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Skip unlock animation"
          className="absolute right-3 top-3 inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
        >
          <span>Skip</span>
          <X size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>

        <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
          {stage >= 2 && !reducedMotion && (
            <span
              aria-hidden="true"
              style={{ background: 'var(--gold-foil)' }}
              className="absolute inset-0 rounded-full opacity-25 transition-transform duration-300 scale-150"
            />
          )}
          <div
            style={{ background: 'var(--gold-bg)', color: 'var(--gold)' }}
            className={`relative flex h-14 w-14 items-center justify-center rounded-full transition-transform duration-300 ${
              stage >= 1 ? 'scale-100' : 'scale-90'
            }`}
          >
            <LockOpen size={24} strokeWidth={1.75} aria-hidden="true" />
          </div>
        </div>

        <div className="space-y-1.5">
          <h2 className="type-section-title text-[var(--text)]">{headline}</h2>
          <p className="text-sm text-[var(--text-2)]">Here&apos;s what you just unlocked.</p>
        </div>

        <ul className="space-y-2 text-left">
          {UNLOCK_ROWS.map((row, index) => (
            <li
              key={row}
              className={`flex items-center gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3.5 py-2.5 text-sm text-[var(--text)] transition-opacity duration-200 ${
                index < visibleRows ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <Check size={16} strokeWidth={2} className="shrink-0 text-[var(--success)]" aria-hidden="true" />
              <span>{row}</span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={() => setOpen(false)}
          className="w-full min-h-11 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] hover:opacity-90"
        >
          Continue
        </button>
      </div>
    </div>
  );
}
