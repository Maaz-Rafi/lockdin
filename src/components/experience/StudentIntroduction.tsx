'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useStudent } from '@/components/auth/StudentProvider';
import { buttonClass, jsonRequest, requestData } from './ui';

const IntroductionDialog = dynamic(() => import('./IntroductionDialog'));

/** Opens the picture tour by itself on a student's first visit. */
export function FirstVisitTour() {
  const router = useRouter();
  const { guideEnabled } = useStudent();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    requestData<{ available: boolean }>('/api/student/introduction', { signal: controller.signal })
      .then((data) => { if (data.available && !controller.signal.aborted) setOpen(true); }).catch(() => {});
    return () => controller.abort();
  }, []);

  return open ? <IntroductionDialog guide={guideEnabled} onFinish={async (outcome, to) => {
    await requestData('/api/student/introduction', jsonRequest('POST', { outcome }));
    setOpen(false);
    if (to) router.push(to);
  }} /> : null;
}

export function ReplayIntroduction() {
  const router = useRouter();
  const { guideEnabled } = useStudent();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={buttonClass} onClick={() => setOpen(true)}>Replay the tour</button>
    {open && <IntroductionDialog guide={guideEnabled} onFinish={(_, to) => {
      setOpen(false);
      if (to) router.push(to);
    }} />}
  </>;
}
