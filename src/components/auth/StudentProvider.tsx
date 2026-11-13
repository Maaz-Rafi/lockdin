'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { InboxProvider } from '@/components/updates/Inbox';
import type { Profile } from '@/types';

const StudentContext = createContext<{ profile: Profile; setProfile: (profile: Profile) => void; xp: number | null } | null>(null);

export function StudentProvider({ profile: initialProfile, children }: { profile: Profile; children: React.ReactNode }) {
  const [profile, setProfile] = useState(initialProfile);
  const [xp, setXp] = useState<number | null>(null);
  useEffect(() => {
    let pending: AbortController | undefined;
    const refresh = () => {
      if (document.hidden) return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      void fetch('/api/student/xp', { cache: 'no-store', signal: controller.signal })
        .then(async response => {
          if (!response.ok) return;
          const { xp } = await response.json();
          if (!controller.signal.aborted && Number.isSafeInteger(xp)) setXp(xp);
        }).catch(() => {});
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('student-xp-changed', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      pending?.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('student-xp-changed', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [initialProfile.id]);
  useEffect(() => {
    let active = true;
    const check = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const response = await fetch('/api/student/session', { cache: 'no-store' });
        if (!active) return;
        if (!response.ok) { window.location.replace(response.status === 401 ? '/login?error=session' : '/access-pending'); return; }
        const data = await response.json();
        if (data.profile.id !== initialProfile.id) { window.location.reload(); return; }
        setProfile(data.profile);
      } catch { if (active) window.location.replace('/access-pending'); }
    };
    const onFocus = () => { void check(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    const interval = window.setInterval(onFocus, 60000);
    return () => { active = false; window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); window.clearInterval(interval); };
  }, [initialProfile.id]);
  return <StudentContext.Provider value={{ profile, setProfile, xp }}><InboxProvider key={profile.id} owner={profile.id}>{children}</InboxProvider></StudentContext.Provider>;
}

export function useStudent() {
  const value = useContext(StudentContext);
  if (!value) throw new Error('Student pages require an approved student session.');
  return value;
}
