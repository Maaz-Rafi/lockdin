import { redirect } from 'next/navigation';
import { googleProviderEnabled } from '@/lib/auth/admin';
import { doorState } from '@/lib/auth/door';
import { getStudentAccess } from '@/lib/auth/student';
import { Door } from './Door';

/** /login and /signup are the same door with another tab open. */
export async function DoorPage({ start, searchParams }: { start: 'login' | 'signup'; searchParams: Promise<{ error?: string }> }) {
  const access = await getStudentAccess();
  if (access.authorized) redirect('/dashboard');
  if (access.email) redirect('/access-pending');
  const [{ error }, state, googleEnabled] = await Promise.all([searchParams, doorState(), googleProviderEnabled()]);
  return <Door start={start} college={state.college} collegeOnly={state.collegeOnly} googleEnabled={googleEnabled} error={typeof error === 'string' ? error : undefined} />;
}
