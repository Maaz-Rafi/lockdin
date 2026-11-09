import { requireApprovedStudent } from '@/lib/auth/student';
import { StudentProvider } from '@/components/auth/StudentProvider';

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireApprovedStudent();
  return <StudentProvider profile={profile}>{children}</StudentProvider>;
}
