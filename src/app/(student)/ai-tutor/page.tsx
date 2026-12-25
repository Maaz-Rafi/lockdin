import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { hand } from '@/components/tutor/hand';
import { TutorHome } from '@/components/tutor/TutorHome';
import { readGuideSettings } from '@/lib/guide/server';

export const metadata: Metadata = { title: 'AI Tutor | LOCKD.IN' };

export default async function AiTutorPage() {
  const settings = await readGuideSettings();
  if (!settings.enabled) redirect('/dashboard');
  return <TutorHome fontClass={hand.variable} />;
}
