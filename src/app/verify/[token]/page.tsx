import type { Metadata } from 'next';
import { VerifyDoor } from '@/components/door/VerifyDoor';
import { peekLink } from '@/lib/auth/door';

// The address holds a one-time link, so it is never sent on to another site.
export const metadata: Metadata = { title: 'Verify your email | LOCKD.IN', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <VerifyDoor token={token} link={await peekLink(token)} />;
}
