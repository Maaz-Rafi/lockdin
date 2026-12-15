import { redirect } from 'next/navigation';
import { readGuideSettings } from '@/lib/guide/server';
import { LockieSessionChat } from '@/components/guide/LockieSessionChat';

export default async function GuidePage() {
  const settings = await readGuideSettings();
  if (!settings.enabled) {
    redirect('/dashboard');
  }
  return <LockieSessionChat />;
}
