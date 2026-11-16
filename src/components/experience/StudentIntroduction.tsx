'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type IntroductionStep } from '@/lib/experience/shared';
import { buttonClass, ErrorMessage, jsonRequest, requestData } from './ui';

const IntroductionDialog = dynamic(() => import('./IntroductionDialog'));
type Introduction = { available: boolean; steps: IntroductionStep[] };

export function DashboardIntroduction() {
  const router = useRouter();
  const [steps, setSteps] = useState<IntroductionStep[]>();
  useEffect(() => {
    const controller = new AbortController();
    requestData<Introduction>('/api/student/introduction', { signal: controller.signal })
      .then(data => { if (data.available && !controller.signal.aborted) setSteps(data.steps); }).catch(() => {});
    return () => controller.abort();
  }, []);

  return steps ? <IntroductionDialog steps={steps} onFinish={async (outcome, vault) => {
    await requestData('/api/student/introduction', jsonRequest('POST', { outcome }));
    setSteps(undefined);
    if (vault) router.push('/vault');
  }} /> : null;
}

export function ReplayIntroduction() {
  const router = useRouter();
  const [steps, setSteps] = useState<IntroductionStep[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function replay() {
    setBusy(true);
    setError('');
    try { setSteps((await requestData<Introduction>('/api/student/introduction?replay=1')).steps); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <>
    <button className={buttonClass} disabled={busy} onClick={() => void replay()}>{busy ? 'Opening…' : 'Replay Introduction'}</button>
    <ErrorMessage text={error} />
    {steps && <IntroductionDialog steps={steps} onFinish={(_, vault) => {
      setSteps(undefined);
      if (vault) router.push('/vault');
    }} />}
  </>;
}
