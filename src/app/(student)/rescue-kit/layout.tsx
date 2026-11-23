import { LaunchFeatureStatus } from '@/components/layout/LaunchFeatureStatus';

const RESCUE_KIT_RELEASED = false;

export default function RescueKitLayout({ children }: { children: React.ReactNode }) {
  if (RESCUE_KIT_RELEASED) return children;

  return (
    <LaunchFeatureStatus
      title="Last-Night Rescue Kit — validation pending"
      message="The Rescue Kit is paused until its complete assignment, submission, saved-work, and grading workflow passes staging checks."
      links={[
        { href: '/subjects', label: 'Browse subjects' },
        { href: '/vault', label: 'Open Notes Vault' },
      ]}
    />
  );
}
