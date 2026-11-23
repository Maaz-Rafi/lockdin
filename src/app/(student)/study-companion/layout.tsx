import { LaunchFeatureStatus } from '@/components/layout/LaunchFeatureStatus';

const STUDENT_AI_GENERATION_RELEASED = false;

export default function CompanionLayout({ children }: { children: React.ReactNode }) {
  if (STUDENT_AI_GENERATION_RELEASED) return children;

  return (
    <LaunchFeatureStatus
      title="AI Study Companion — coming soon"
      message="Student AI answers, citations, flashcards, guides, and other generated study tools are paused while eligibility, privacy, and spending safeguards are completed. Uploaded study sources will not be sent to an AI provider during this pause. Subjects and the Notes Vault remain available."
      links={[
        { href: '/subjects', label: 'Browse subjects' },
        { href: '/vault', label: 'Open Notes Vault' },
      ]}
    />
  );
}
