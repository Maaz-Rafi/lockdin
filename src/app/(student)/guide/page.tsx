import { redirect } from 'next/navigation';
import { readGuideSettings } from '@/lib/guide/server';
import { FirstVisitTour } from '@/components/experience/StudentIntroduction';
import { LockieSessionChat } from '@/components/guide/LockieSessionChat';

export default async function GuidePage({
  searchParams,
}: {
  searchParams: Promise<{ subjectId?: string; chapterId?: string; sessionId?: string }>;
}) {
  const settings = await readGuideSettings();
  if (!settings.enabled) {
    redirect('/dashboard');
  }
  const sp = await searchParams;
  return (
    <>
      <LockieSessionChat
        initialSubjectId={typeof sp?.subjectId === 'string' ? sp.subjectId : undefined}
        initialChapterId={typeof sp?.chapterId === 'string' ? sp.chapterId : undefined}
        initialSessionId={typeof sp?.sessionId === 'string' ? sp.sessionId : undefined}
      />
      <FirstVisitTour />
    </>
  );
}
