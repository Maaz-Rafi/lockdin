import { LaunchFeatureStatus } from '@/components/layout/LaunchFeatureStatus';

const STUDENT_COMMUNITY_RELEASED = false;

export default function CommunityLayout({ children }: { children: React.ReactNode }) {
  if (STUDENT_COMMUNITY_RELEASED) return children;

  return (
    <LaunchFeatureStatus
      title="Community — access checks in progress"
      message="Student community spaces are paused until cross-account access, membership, reporting, and moderation checks pass on staging."
      links={[
        { href: '/subjects', label: 'Browse subjects' },
        { href: '/vault', label: 'Open Notes Vault' },
      ]}
    />
  );
}
