import type { Metadata } from 'next';
import { requireApprovedStudent } from '@/lib/auth/student';
import { StudentProvider } from '@/components/auth/StudentProvider';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireApprovedStudent();
  return <StudentProvider profile={profile}>{children}</StudentProvider>;
}
