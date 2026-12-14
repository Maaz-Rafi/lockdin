'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  countActivePresenceKeys,
  formatPresenceBanner,
  PRESENCE_CHANNEL_TOPIC,
  PRESENCE_HEARTBEAT_MS,
} from '@/lib/presence/logic.mjs';

type PresenceContextValue = {
  activeCount: number | null;
  eligible: boolean;
  connected: boolean;
};

const PresenceContext = createContext<PresenceContextValue>({
  activeCount: null,
  eligible: false,
  connected: false,
});

export function StudentPresenceProvider({
  studentId,
  children,
}: {
  studentId: string;
  children: React.ReactNode;
}) {
  const [activeCount, setActiveCount] = useState<number | null>(null);
  const [eligible, setEligible] = useState(false);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | null = null;
    let heartbeatTimer: number | undefined;
    let supabaseClient: ReturnType<typeof createClient> | null = null;
    let isEligible = false;

    const sendServerHeartbeat = (isVisible: boolean, useBeacon = false) => {
      if (!isEligible) return;
      const payload = JSON.stringify({ active: isVisible });
      if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          navigator.sendBeacon('/api/student/presence', new Blob([payload], { type: 'application/json' }));
          return;
        } catch {
          // Fall through to keepalive fetch
        }
      }
      void fetch('/api/student/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: useBeacon,
      })
        .then(async (res) => {
          if (!res.ok || !active) return;
          const data = await res.json().catch(() => null);
          if (typeof data?.activeCount === 'number' && !channel) {
            setActiveCount(data.activeCount);
          }
        })
        .catch(() => {});
    };

    const syncPresence = () => {
      if (!channel || !active) return;
      const state = channel.presenceState();
      setActiveCount(countActivePresenceKeys(state, Date.now()));
    };

    const trackVisibility = () => {
      if (!channel || !isEligible) return;
      const visible = document.visibilityState === 'visible';
      if (visible) {
        void channel.track({ active: true, ts: Date.now() });
        sendServerHeartbeat(true, false);
      } else {
        void channel.untrack();
        sendServerHeartbeat(false, true);
      }
    };

    async function init() {
      try {
        const res = await fetch('/api/student/presence', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const meta = (await res.json()) as {
          eligible: boolean;
          channel?: string;
          presenceKey?: string | null;
          activeCount?: number | null;
        };
        if (!active) return;
        setEligible(Boolean(meta.eligible));
        isEligible = Boolean(meta.eligible);
        if (typeof meta.activeCount === 'number') {
          setActiveCount(meta.activeCount);
        }
        if (!meta.eligible || !meta.presenceKey) return;

        supabaseClient = createClient();
        const { data: sessionData } = await supabaseClient.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token || !active) return;
        await supabaseClient.realtime.setAuth(token);

        channel = supabaseClient.channel(meta.channel || PRESENCE_CHANNEL_TOPIC, {
          config: {
            private: true,
            presence: { key: meta.presenceKey },
          },
        });

        channel
          .on('presence', { event: 'sync' }, syncPresence)
          .on('presence', { event: 'join' }, syncPresence)
          .on('presence', { event: 'leave' }, syncPresence)
          .subscribe((status) => {
            if (!active) return;
            setConnected(status === 'SUBSCRIBED');
            if (status === 'SUBSCRIBED' && document.visibilityState === 'visible') {
              void channel?.track({ active: true, ts: Date.now() });
              sendServerHeartbeat(true, false);
            }
          });

        heartbeatTimer = window.setInterval(() => {
          if (document.visibilityState !== 'visible') return;
          void channel?.track({ active: true, ts: Date.now() });
          sendServerHeartbeat(true, false);
          syncPresence();
        }, PRESENCE_HEARTBEAT_MS);

        document.addEventListener('visibilitychange', trackVisibility);
        window.addEventListener('pagehide', handlePageHide);
        window.addEventListener('online', trackVisibility);
      } catch {
        // Presence degradation should never disrupt study workflows.
      }
    }

    const handlePageHide = () => {
      if (!isEligible) return;
      void channel?.untrack();
      sendServerHeartbeat(false, true);
    };

    void init();

    return () => {
      active = false;
      if (heartbeatTimer !== undefined) window.clearInterval(heartbeatTimer);
      document.removeEventListener('visibilitychange', trackVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('online', trackVisibility);
      if (isEligible) {
        void channel?.untrack();
        sendServerHeartbeat(false, true);
      }
      if (channel && supabaseClient) {
        void supabaseClient.removeChannel(channel);
      }
    };
  }, [studentId]);

  return (
    <PresenceContext.Provider value={{ activeCount, eligible, connected }}>
      {children}
    </PresenceContext.Provider>
  );
}

export function useStudentPresence() {
  return useContext(PresenceContext);
}

export function LivePresencePill({
  variant = 'topbar',
  nextExamDays = null,
}: {
  variant?: 'topbar' | 'hero';
  nextExamDays?: number | null;
}) {
  const { activeCount } = useStudentPresence();
  const label = formatPresenceBanner(activeCount ?? 0, variant === 'hero' && typeof nextExamDays === 'number' ? nextExamDays : null);
  const aboveThreshold = (activeCount ?? 0) >= 5;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Live student activity: ${label}`}
      data-testid={variant === 'hero' ? 'dashboard-live-presence' : 'navbar-live-presence'}
      className={
        variant === 'hero'
          ? 'inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface-2)] px-3 py-1 text-xs font-medium text-[var(--text)]'
          : 'hidden lg:inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--text)]'
      }
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {aboveThreshold && (
          <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-75 motion-safe:animate-ping" />
        )}
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)]" />
      </span>
      <span className="truncate">{label}</span>
    </div>
  );
}
