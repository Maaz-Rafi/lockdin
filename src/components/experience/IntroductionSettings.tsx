'use client';

import dynamic from 'next/dynamic';
import { Shimmer } from '@/components/ui/Shimmer';
import { useEffect, useState, type FormEvent } from 'react';
import { buttonClass, ErrorMessage, jsonRequest, panelClass, primaryClass, requestData } from './ui';

const IntroductionDialog = dynamic(() => import('./IntroductionDialog'));
const endpoint = '/api/admin/introduction';
type Settings = { enabled: boolean; completed: number; skipped: number };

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      await requestData(endpoint, jsonRequest('PATCH', { enabled: settings?.enabled }));
      setSaved(true);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <section className={panelClass}>
    <h2 className="text-lg font-bold">Welcome tour</h2>
    <ErrorMessage text={error} />
    {!settings && !error && <Shimmer label="Loading the welcome tour…" />}
    {settings && <form onSubmit={submit} className="space-y-4">
      <label className="inline-flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={settings.enabled} onChange={event => setSettings({ ...settings, enabled: event.target.checked })} />
        Show the picture tour on a student’s first visit
      </label>
      <p className="text-sm text-[var(--text-2)]">{settings.completed} completed · {settings.skipped} skipped</p>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} className={primaryClass}>{busy ? 'Saving…' : 'Save settings'}</button>
        <button type="button" className={buttonClass} onClick={() => setPreview(true)}>Preview the tour</button>
      </div>
      {saved && <p role="status">Saved.</p>}
    </form>}
    {preview && <IntroductionDialog preview onFinish={() => setPreview(false)} />}
  </section>;
}
