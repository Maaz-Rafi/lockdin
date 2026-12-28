'use client';

import { useEffect, useMemo, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { FREE_LAUNCH_PRESETS, freeLaunchExpiry, freeLaunchStatus } from '@/lib/billing/free-launch.mjs';

type Campaign = {
  enabled: boolean;
  title: string;
  description: string;
  starts_at: string | null;
  expires_at: string | null;
  duration_days: number;
};
type Audit = { id: number; actor: string; action: string; created_at: string; detail: Record<string, unknown> };
type Data = { campaign: Campaign; audit: Audit[]; asOf: number };

const panel = 'rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4';
const input = 'w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2 text-sm';
const button = 'rounded-lg border border-[var(--line)] px-3 py-2 text-sm hover:border-[var(--accent)] disabled:opacity-50';
const primary = 'rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50';

function istDateTime(value: string | null) {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const part = Object.fromEntries(parts.map(item => [item.type, item.value]));
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}

function fromIstDateTime(value: string) {
  if (!value) return null;
  const date = new Date(`${value}:00+05:30`);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function localDate(value: string | null) {
  if (!value) return 'Not set';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value)) + ' IST';
}

export default function FreeLaunchSettings() {
  const [data, setData] = useState<Data | null>(null);
  const [title, setTitle] = useState('LOCKD.IN Free Launch');
  const [description, setDescription] = useState('Free access for approved LOCKD.IN students during the launch period.');
  const [startsAt, setStartsAt] = useState('');
  const [duration, setDuration] = useState(30);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function fetchSettings(signal?: AbortSignal): Promise<Data> {
    const response = await fetch('/api/admin/free-launch', { cache: 'no-store', signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Free Launch settings could not load.');
    return result as Data;
  }

  function applySettings(loaded: Data) {
    setData(loaded);
    setTitle(!loaded.campaign.title || loaded.campaign.title === 'Founding Batch Access'
      ? 'LOCKD.IN Free Launch' : loaded.campaign.title);
    setDescription(!loaded.campaign.description || loaded.campaign.description === 'Premium is free during the launch window.'
      ? 'Free access for approved LOCKD.IN students during the launch period.' : loaded.campaign.description);
    setStartsAt(istDateTime(loaded.campaign.starts_at));
    setDuration(loaded.campaign.duration_days || 30);
    setEnabled(loaded.campaign.enabled);
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetchSettings(controller.signal).then(loaded => {
      if (!controller.signal.aborted) applySettings(loaded);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Free Launch settings could not load.');
    });
    return () => controller.abort();
  }, []);

  const startsIso = fromIstDateTime(startsAt);
  const previewExpiry = useMemo(() => freeLaunchExpiry(startsIso, duration), [startsIso, duration]);
  const status = data ? freeLaunchStatus(data.campaign, data.asOf) : 'Disabled';

  async function submit(action: 'save' | 'end') {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/free-launch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'end' ? { action } : {
          action,
          settings: { title, description, startsAt: startsIso, durationDays: duration, enabled },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Free Launch settings could not save.');
      applySettings(await fetchSettings());
      setNotice(action === 'end' ? 'Free Launch ended. Existing paid memberships remain unchanged.' : 'Free Launch settings saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Free Launch settings could not save.');
    } finally { setBusy(false); }
  }

  return <section className="space-y-3" aria-labelledby="free-launch-heading">
    <div>
      <h2 id="free-launch-heading" className="text-lg font-semibold">Free Launch Access</h2>
      <p className="mt-1 text-sm text-[var(--text-2)]">A sitewide, time-limited entitlement for approved students. It never creates paid records or charges students.</p>
    </div>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {notice && <p role="status" className="text-sm text-[var(--accent-text)]">{notice}</p>}
    {!data && !error && <Shimmer label="Loading Free Launch settings…" />}
    {data && <>
      <div className={panel + ' grid gap-2 sm:grid-cols-3'}>
        <div><p className="text-xs text-[var(--text-2)]">Status</p><p className="font-semibold">{status}</p></div>
        <div><p className="text-xs text-[var(--text-2)]">Starts (IST)</p><p className="text-sm">{localDate(data.campaign.starts_at)}</p></div>
        <div><p className="text-xs text-[var(--text-2)]">Expires (IST)</p><p className="text-sm">{localDate(data.campaign.expires_at)}</p></div>
      </div>
      <form className={panel + ' space-y-4'} onSubmit={event => { event.preventDefault(); void submit('save'); }}>
        <label className="grid gap-1 text-sm">Campaign name
          <input className={input} value={title} maxLength={100} onChange={event => setTitle(event.target.value)} required />
        </label>
        <label className="grid gap-1 text-sm">Student-facing description
          <textarea className={input} value={description} maxLength={300} rows={2} onChange={event => setDescription(event.target.value)} />
        </label>
        <label className="grid max-w-sm gap-1 text-sm">Start date and time (IST)
          <input className={input} type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} />
        </label>
        <fieldset className="space-y-2">
          <legend className="text-sm">Duration from the start date</legend>
          <div className="flex flex-wrap gap-2">
            {FREE_LAUNCH_PRESETS.map(days => <button key={days} type="button" aria-pressed={duration === days}
              className={button + (duration === days ? ' border-[var(--accent)] text-[var(--accent)]' : '')}
              onClick={() => setDuration(days)}>{days} days</button>)}
          </div>
          <label className="grid max-w-sm gap-1 text-sm">Custom duration (1–365 days)
            <input className={input} type="number" min={1} max={365} step={1} value={duration}
              onChange={event => setDuration(Number(event.target.value))} required />
          </label>
        </fieldset>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
          <span>Enable Free Launch Access. This takes effect only after I save, and only from the selected start time.</span>
        </label>
        <div className="rounded-lg border border-[var(--line)] p-3 text-sm" aria-live="polite">
          <p className="font-medium">Policy preview</p>
          <p>{enabled ? 'Approved students receive temporary Premium-equivalent access; existing approval and AI allowances still apply.' : 'Disabled: existing student approval and membership rules continue unchanged.'}</p>
          <p>Start: {localDate(startsIso)} · End: {localDate(previewExpiry)}</p>
          <p>Changing duration recalculates expiry from the saved start; it does not restart the campaign timer.</p>
          <p>Payment collection remains off for this campaign. Expiry never enables checkout automatically.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={busy || !Number.isInteger(duration) || duration < 1 || duration > 365 || (enabled && !startsIso)}>
            {busy ? 'Saving…' : 'Save settings'}
          </button>
          <button type="button" className={button} disabled={busy || !data.campaign.enabled}
            onClick={() => { if (confirm('End Free Launch access immediately? Existing paid membership dates are not changed.')) void submit('end'); }}>
            End now
          </button>
        </div>
      </form>
      <div className={panel + ' space-y-2'}>
        <h3 className="font-semibold">Administrative history</h3>
        {!data.audit.length && <p className="text-sm text-[var(--text-2)]">No Free Launch changes recorded.</p>}
        {data.audit.slice(0, 8).map(item => <div key={item.id} className="space-y-1 border-t border-[var(--line)] pt-2 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <span>{item.action === 'free-launch-end' ? 'Ended' : 'Settings saved'} · {item.actor}</span>
            <time dateTime={item.created_at}>{localDate(item.created_at)}</time>
          </div>
          <p className="text-xs text-[var(--text-2)]">
            {item.detail.title ? `${String(item.detail.title)} · ` : ''}
            {item.detail.enabled === false ? 'Disabled' : item.detail.enabled === true ? 'Enabled' : 'Ended'} · {' '}
            {Number.isInteger(item.detail.duration_days) ? `${String(item.detail.duration_days)} days · ` : ''}
            {item.detail.starts_at ? `Starts ${localDate(String(item.detail.starts_at))} · ` : ''}
            {item.detail.expires_at ? `Expires ${localDate(String(item.detail.expires_at))}` : ''}
          </p>
        </div>)}
      </div>
    </>}
  </section>;
}
