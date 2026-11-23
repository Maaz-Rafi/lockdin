import { LaunchFeatureStatus } from '@/components/layout/LaunchFeatureStatus';

const REALTIME_BATTLES_RELEASED = false;

export default function ArenaLayout({ children }: { children: React.ReactNode }) {
  if (REALTIME_BATTLES_RELEASED) return children;

  return (
    <LaunchFeatureStatus
      title="Battle Arena — validation pending"
      message="Live multiplayer matches are not available until the complete two-student workflow, match results, and access controls pass staging verification."
      links={[{ href: '/quiz', label: 'Practice with Quiz Arena' }]}
    />
  );
}
