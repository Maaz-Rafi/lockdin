import { redirect } from 'next/navigation';
import { readGuideSettings } from '@/lib/guide/server';
import { LockieSessionChat } from '@/components/guide/LockieSessionChat';

export default async function GuidePage({
  searchParams,
}: {
  searchParams: Promise<{ subjectId?: string; chapterId?: string }>;
}) {
  const settings = await readGuideSettings();
  if (!settings.enabled) {
    redirect('/dashboard');
  }
  const sp = await searchParams;
  return (
    <LockieSessionChat
      initialSubjectId={typeof sp?.subjectId === 'string' ? sp.subjectId : undefined}
      initialChapterId={typeof sp?.chapterId === 'string' ? sp.chapterId : undefined}
    />
  );
}
