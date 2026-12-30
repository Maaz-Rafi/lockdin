import type { Metadata } from 'next';
import { requireApprovedStudent } from '@/lib/auth/student';
import { StudentProvider } from '@/components/auth/StudentProvider';
import { WarmLinks } from '@/components/layout/WarmLinks';
import { readGuideSettings } from '@/lib/guide/server';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const [profile, guideSettings] = await Promise.all([
    requireApprovedStudent(),
    readGuideSettings(),
  ]);
  return (
    <StudentProvider
      profile={profile}
      guideConfig={{
        enabled: guideSettings.enabled,
        rolloutAt: guideSettings.rollout_at,
        motionDefault: guideSettings.motion_default,
      }}
    >
      <WarmLinks />
      {children}
    </StudentProvider>
  );
}
