import type { Metadata } from 'next';
import { DoorPage } from '@/components/door/DoorPage';

export const metadata: Metadata = { title: 'Log in | LOCKD.IN', robots: { index: false, follow: false } };

export default function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <DoorPage start="login" searchParams={searchParams} />;
}
