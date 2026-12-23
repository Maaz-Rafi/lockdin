'use client';

import { useState } from 'react';
import { type IntroductionStep } from '@/lib/experience/shared';
import Dialog from './Dialog';
import { buttonClass, ErrorMessage, primaryClass } from './ui';

export default function IntroductionDialog({ steps, onFinish, preview = false }: {
  steps: IntroductionStep[];
  onFinish: (outcome: 'completed' | 'skipped', vault?: boolean) => Promise<void> | void;
  preview?: boolean;
}) {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function finish(outcome: 'completed' | 'skipped', vault = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await onFinish(outcome, vault); }
    catch (reason) { setError((reason as Error).message); setBusy(false); }
  }

  return <Dialog title={preview ? 'Introduction preview' : 'Welcome to LOCKD.IN'} onClose={() => void finish('skipped')}>
    <div className="space-y-4">
      <p aria-live="polite" className="text-sm font-semibold text-[var(--accent-text)]">{step + 1} of {steps.length}</p>
      <div key={step} className="space-y-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
        <h3 className="break-words text-xl font-bold">{steps[step].heading}</h3>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--text-2)]">{steps[step].description}</p>
      </div>
      <ErrorMessage text={error} />
      <div className="flex flex-wrap items-center gap-2">
        {step > 0 && <button className={buttonClass} disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
        {step === 1 && !preview && <button className={buttonClass} disabled={busy} onClick={() => void finish('completed', true)}>Explore Notes Vault</button>}
        {step < steps.length - 1
          ? <button className={primaryClass} disabled={busy} onClick={() => setStep(step + 1)}>Next</button>
          : <button className={primaryClass} disabled={busy} onClick={() => void finish('completed')}>{busy ? 'Saving…' : preview ? 'Finish preview' : 'Start Studying'}</button>}
        <button className={buttonClass} disabled={busy} onClick={() => void finish('skipped')}>Skip</button>
      </div>
    </div>
  </Dialog>;
}
