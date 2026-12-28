import type { Metadata } from 'next';
import { DoorPage } from '@/components/door/DoorPage';

export const metadata: Metadata = { title: 'Sign up | LOCKD.IN', robots: { index: false, follow: false } };

export default function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <DoorPage start="signup" searchParams={searchParams} />;
}
