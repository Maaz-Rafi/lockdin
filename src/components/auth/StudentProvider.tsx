'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import type { Profile } from '@/types';

const StudentContext = createContext<{ profile: Profile; setProfile: (profile: Profile) => void } | null>(null);

export function StudentProvider({ profile: initialProfile, children }: { profile: Profile; children: React.ReactNode }) {
  const [profile, setProfile] = useState(initialProfile);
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
  return <StudentContext.Provider value={{ profile, setProfile }}>{children}</StudentContext.Provider>;
}

export function useStudent() {
  const value = useContext(StudentContext);
  if (!value) throw new Error('Student pages require an approved student session.');
  return value;
}
