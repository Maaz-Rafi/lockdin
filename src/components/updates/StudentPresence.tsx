'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { formatPresenceBanner, PRESENCE_HEARTBEAT_MS } from '@/lib/presence/logic.mjs';

const PresenceContext = createContext<number | null>(null);

/**
 * Tells the server "this student is here" while a tab is open and visible, and reads back how many are.
 * The server's count is the only one shown, so every student sees the same number.
 */
export function StudentPresenceProvider({ studentId, children }: { studentId: string; children: React.ReactNode }) {
  const [activeCount, setActiveCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const beat = () => {
      if (document.visibilityState !== 'visible') return;
      void fetch('/api/student/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"active":true}',
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && typeof data?.activeCount === 'number') setActiveCount(data.activeCount);
        })
        // The count must never get in the way of studying.
        .catch(() => {});
    };
    // Another open tab of the same student brings them straight back with its next beat.
    const leave = () => {
      navigator.sendBeacon?.('/api/student/presence', new Blob(['{"active":false}'], { type: 'application/json' }));
    };
    beat();
    const timer = window.setInterval(beat, PRESENCE_HEARTBEAT_MS);
    document.addEventListener('visibilitychange', beat);
    window.addEventListener('online', beat);
    window.addEventListener('pagehide', leave);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', beat);
      window.removeEventListener('online', beat);
      window.removeEventListener('pagehide', leave);
    };
  }, [studentId]);

  return <PresenceContext.Provider value={activeCount}>{children}</PresenceContext.Provider>;
}

export function LivePresencePill({
  variant = 'topbar',
  nextExamDays = null,
}: {
  /** compact is for phones, where the top bar has no room left. */
  variant?: 'topbar' | 'hero' | 'compact';
  nextExamDays?: number | null;
}) {
  const count = useContext(PresenceContext);
  if (!count) return null;
  const label = formatPresenceBanner(count, variant === 'hero' ? nextExamDays : null);
  return (
    <div
      role="status"
      title={label}
      data-testid={variant === 'hero' ? 'dashboard-live-presence' : 'navbar-live-presence'}
      className={`${variant === 'topbar' ? 'hidden sm:inline-flex' : variant === 'compact' ? 'inline-flex sm:hidden' : 'inline-flex'} items-center gap-2 whitespace-nowrap rounded-full border border-[var(--line)] bg-[var(--surface-2)] py-1 text-xs font-medium text-[var(--text)] ${variant === 'hero' ? 'px-3' : variant === 'compact' ? 'px-2' : 'px-2.5'}`}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-75 motion-safe:animate-ping" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)]" />
      </span>
      {variant === 'hero' ? <span>{label}</span> : (
        <>
          <span className="hidden xl:inline">{label}</span>
          <span className="xl:hidden"><span className="sr-only">{label}</span><span aria-hidden="true">{count} live</span></span>
        </>
      )}
    </div>
  );
}
