import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { BrandMark } from '@/components/layout/BrandMark';
import { getStudentAccess } from '@/lib/auth/student';
import { StudentStatusActions } from '@/components/auth/StudentStatusActions';
import { MoveDoor } from '@/components/door/MoveDoor';
import { doorState } from '@/lib/auth/door';

export const metadata: Metadata = {
  title: 'Access Pending | LOCKD.IN',
  robots: { index: false, follow: false },
};

export default async function AccessPendingPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const [access, { add }] = await Promise.all([getStudentAccess(), searchParams]);
  // Gmail students may add their college email before they have to.
  const early = access.authorized && add === '1' && !access.profile?.college_verified_at && (await doorState()).college;
  if (early) return <MoveDoor name={access.profile?.full_name ?? ''} gmail={access.email ?? ''} early />;
  if (access.authorized) redirect('/dashboard');
  if (access.status === 401) redirect('/login?error=session');
  if (access.reason === 'pending' && access.email && (await doorState()).college)
    return <MoveDoor name={access.profile?.full_name ?? ''} gmail={access.email} />;
  const messages: Record<string, string> = {
    pending: 'Your account is not active yet. Log out and sign in again, or try later.',
    suspended: 'Your student access has been suspended. Contact the website administrator.',
    banned: 'Your student access has been blocked. Contact the website administrator.',
    profile: 'Your account profile is unavailable. Contact the administrator to check the profiles setup.',
    identity: 'This account has no verified college email. Sign out and sign up with your college email.',
    unavailable: 'Student verification is temporarily unavailable. Please try again later or contact the administrator.',
  };
  return <main className="min-h-screen flex items-center justify-center p-6">
    <section className="w-full max-w-lg bg-[var(--surface)] border border-[var(--line)] p-8 rounded-2xl space-y-5">
      <Link href="/" className="inline-flex items-center gap-2 text-[var(--accent-text)] font-bold"><BrandMark />LOCKD.IN</Link>
      <h1 className="text-2xl font-bold">{access.reason === 'pending' ? 'Student verification unavailable' : 'Student access unavailable'}</h1>
      {access.email && <p className="text-sm">Signed in as {access.email}</p>}
      <p role="status" className="text-sm text-[var(--text-2)]">{messages[access.reason] || messages.unavailable}</p>
      <StudentStatusActions />
    </section>
  </main>;
}
