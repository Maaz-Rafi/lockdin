'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { InboxProvider } from '@/components/updates/Inbox';
import { StudentPresenceProvider } from '@/components/updates/StudentPresence';
import { useTheme, type ThemePreference } from '@/components/theme/ThemeProvider';
import { resolveStudentMode } from '@/lib/guide/mode.mjs';
import { useLockieMotionIntensity, setLockieMotionIntensity, type MotionIntensity } from '@/components/guide/Lockie';
import type { Profile } from '@/types';

export interface GuideRuntimeConfig {
  enabled: boolean;
  rolloutAt: string;
  motionDefault: MotionIntensity;
}

interface StudentContextValue {
  profile: Profile;
  setProfile: (profile: Profile) => void;
  xp: number | null;
  effectiveMode: 'guide' | 'classic';
  guideEnabled: boolean;
  setPreferredMode: (next: 'guide' | 'classic') => Promise<void>;
  motionIntensity: MotionIntensity;
  setMotionIntensity: (next: MotionIntensity) => void;
}

const StudentContext = createContext<StudentContextValue | null>(null);

export function StudentProvider({
  profile: initialProfile,
  guideConfig = { enabled: false, rolloutAt: '2099-01-01T00:00:00Z', motionDefault: 'full' },
  children,
}: {
  profile: Profile;
  guideConfig?: GuideRuntimeConfig;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState(initialProfile);
  const [xp, setXp] = useState<number | null>(null);
  const { adoptProfilePreference, registerProfileSync } = useTheme();
  const motionIntensity = useLockieMotionIntensity(guideConfig.motionDefault);

  const modeState = useMemo(
    () =>
      resolveStudentMode({
        profile,
        guideSettings: { enabled: guideConfig.enabled, rollout_at: guideConfig.rolloutAt },
      }),
    [profile, guideConfig.enabled, guideConfig.rolloutAt],
  );

  const setPreferredMode = useCallback(
    async (next: 'guide' | 'classic') => {
      if (!guideConfig.enabled) return;
      setProfile((current) => ({ ...current, preferred_mode: next }));
      try {
        await fetch('/api/student/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferred_mode: next }),
        });
      } catch {
        // Non-blocking: local state updated and server profile will sync next focus
      }
      router.push(next === 'guide' ? '/guide' : '/dashboard');
    },
    [guideConfig.enabled, router],
  );
  useEffect(() => {
    adoptProfilePreference(profile.theme_preference);
  }, [profile.theme_preference, adoptProfilePreference]);
  useEffect(() => {
    registerProfileSync((next: ThemePreference) => {
      setProfile((current) => ({ ...current, theme_preference: next }));
      void fetch('/api/student/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme_preference: next }),
      }).catch(() => {});
    });
    return () => registerProfileSync(null);
  }, [registerProfileSync]);
  useEffect(() => {
    let pending: AbortController | undefined;
    let lastXpAt = 0;
    const fetchXp = (force = false) => {
      if (document.hidden) return;
      const now = Date.now();
      if (!force && now - lastXpAt < 15_000) return;
      lastXpAt = now;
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
    const onFocusOrVisibility = () => fetchXp(false);
    const onXpChanged = () => fetchXp(true);
    fetchXp(true);
    window.addEventListener('focus', onFocusOrVisibility);
    window.addEventListener('student-xp-changed', onXpChanged);
    document.addEventListener('visibilitychange', onFocusOrVisibility);
    return () => {
      pending?.abort();
      window.removeEventListener('focus', onFocusOrVisibility);
      window.removeEventListener('student-xp-changed', onXpChanged);
      document.removeEventListener('visibilitychange', onFocusOrVisibility);
    };
  }, [initialProfile.id]);
  useEffect(() => {
    let active = true;
    let pending: AbortController | undefined;
    let lastCheckedAt = Date.now();
    const check = async (force = false) => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!force && now - lastCheckedAt < 20_000) return;
      lastCheckedAt = now;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const response = await fetch('/api/student/session', { cache: 'no-store', signal: controller.signal });
        if (!active || controller.signal.aborted) return;
        if (!response.ok) { window.location.replace(response.status === 401 ? '/login?error=session' : '/access-pending'); return; }
        const data = await response.json();
        if (data.profile.id !== initialProfile.id) { window.location.reload(); return; }
        setProfile(data.profile);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (active) window.location.replace('/access-pending');
      }
    };
    const onFocus = () => { void check(false); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    const interval = window.setInterval(() => { void check(true); }, 60000);
    return () => { active = false; pending?.abort(); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); window.clearInterval(interval); };
  }, [initialProfile.id]);
  return (
    <StudentContext.Provider
      value={{
        profile,
        setProfile,
        xp,
        effectiveMode: modeState.mode as 'guide' | 'classic',
        guideEnabled: modeState.globallyEnabled,
        setPreferredMode,
        motionIntensity,
        setMotionIntensity: setLockieMotionIntensity,
      }}
    >
      <StudentPresenceProvider key={`presence:${profile.id}`} studentId={profile.id}>
        <InboxProvider key={profile.id} owner={profile.id}>{children}</InboxProvider>
      </StudentPresenceProvider>
    </StudentContext.Provider>
  );
}

export function useStudent() {
  const value = useContext(StudentContext);
  if (!value) throw new Error('Student pages require an approved student session.');
  return value;
}
