import { redirect } from 'next/navigation';
import { StudentLoginForm } from '@/components/auth/StudentLoginForm';
import { googleProviderEnabled } from '@/lib/auth/admin';
import { getStudentAccess } from '@/lib/auth/student';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const access = await getStudentAccess();
  if (access.authorized) redirect('/dashboard');
  if (access.email) redirect('/access-pending');
  const { error } = await searchParams;
  return <StudentLoginForm googleEnabled={await googleProviderEnabled()} error={error} />;
}
