import { LaunchFeatureStatus } from '@/components/layout/LaunchFeatureStatus';

const STUDENT_COMMUNITY_RELEASED = false;

export default function DoubtsLayout({ children }: { children: React.ReactNode }) {
  if (STUDENT_COMMUNITY_RELEASED) return children;

  return (
    <LaunchFeatureStatus
      title="Doubt Drop — access checks in progress"
      message="Community questions and answers are paused until student privacy, cross-account access, and moderation checks pass on staging."
      links={[
        { href: '/subjects', label: 'Browse subjects' },
        { href: '/vault', label: 'Open Notes Vault' },
      ]}
    />
  );
}
