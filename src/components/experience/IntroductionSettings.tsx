'use client';

import dynamic from 'next/dynamic';
import { Shimmer } from '@/components/ui/Shimmer';
import { useEffect, useState, type FormEvent } from 'react';
import { type IntroductionStep } from '@/lib/experience/shared';
import { buttonClass, controlClass, ErrorMessage, Field, jsonRequest, panelClass, primaryClass, requestData } from './ui';

const IntroductionDialog = dynamic(() => import('./IntroductionDialog'));
const endpoint = '/api/admin/introduction';
type Settings = { enabled: boolean; steps: IntroductionStep[]; completed: number; skipped: number };

export default function IntroductionSettings() {
  const [settings, setSettings] = useState<Settings>();
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void requestData<Settings>(endpoint, { signal: controller.signal }).then(setSettings)
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, []);

  function edit(index: number, field: keyof IntroductionStep, value: string) {
    setSettings(previous => previous && { ...previous, steps: previous.steps.map((step, n) => n === index ? { ...step, [field]: value } : step) });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      await requestData(endpoint, jsonRequest('PATCH', settings));
      setSaved(true);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <section className={panelClass}>
    <h2 className="text-lg font-bold">Onboarding Settings</h2>
    <ErrorMessage text={error} />
    {!settings && !error && <Shimmer label="Loading onboarding settings…" />}
    {settings && <form onSubmit={submit} className="space-y-4">
      <label className="inline-flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={settings.enabled} onChange={event => setSettings({ ...settings, enabled: event.target.checked })} />
        Show the introduction on the student’s first eligible Dashboard visit
      </label>
      <p className="text-sm text-[var(--text-2)]">{settings.completed} completed · {settings.skipped} skipped</p>
      {settings.steps.map((step, index) => <fieldset key={index} className="grid min-w-0 gap-3">
        <legend className="mb-2 font-semibold">Step {index + 1}</legend>
        <Field label="Heading"><input required maxLength={80} className={controlClass} value={step.heading} onChange={event => edit(index, 'heading', event.target.value)} /></Field>
        <Field label="Description"><textarea required maxLength={350} rows={3} className={controlClass} value={step.description}
          onChange={event => edit(index, 'description', event.target.value)} /></Field>
      </fieldset>)}
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className={primaryClass}>{busy ? 'Saving…' : 'Save settings'}</button>
        <button type="button" className={buttonClass} onClick={() => setPreview(true)}>Preview introduction</button>
      </div>
      {saved && <p role="status">Onboarding settings saved.</p>}
    </form>}
    {preview && settings && <IntroductionDialog steps={settings.steps} preview onFinish={() => setPreview(false)} />}
  </section>;
}
