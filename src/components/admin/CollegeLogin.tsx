'use client';

import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Shimmer } from '@/components/ui/Shimmer';
import { box, button, field, primary } from '@/components/tutor/admin/api';

type State = { ready: boolean; collegeOnly: boolean; mailFrom: string; key: boolean; left: number | null; mailNote: string; emailLogin: boolean | null; verified: number; waiting: number };

async function call<T>(input?: object): Promise<T> {
  const response = await fetch('/api/admin/door', { cache: 'no-store', ...(input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {}) })
    .catch(() => { throw new Error('The connection dropped. Please try again.'); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'That did not work. Please try again.');
  return data as T;
}
const say = (error: unknown) => (error instanceof Error ? error.message : 'That did not work. Please try again.');

/** Everything for the college email login: the mail key, a test mail, and the switch that shuts Gmail out. */
export function CollegeLogin({ onChange }: { onChange: () => void }) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [key, setKey] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sure, setSure] = useState(false);

  const show = useCallback((next: State) => { setState(next); setFrom((now) => now || next.mailFrom); setError(''); }, []);
  const load = useCallback(() => call<State>().then(show).catch((reason) => setError(say(reason))), [show]);
  useEffect(() => { void load(); }, [load]);

  const run = async (what: string, input: object) => {
    setBusy(what); setNote(null);
    try {
      const reply = await call<{ ok: boolean; note: string }>(input);
      setNote({ ok: reply.ok, text: reply.note });
      if (what === 'key' && reply.ok) setKey('');
      if (what === 'switch') { setSure(false); onChange(); }
      await load();
    } catch (reason) { setNote({ ok: false, text: say(reason) }); }
    setBusy('');
  };

  if (error) return <section className={box}><p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p><button type="button" className={`${button} mt-2`} onClick={() => void load()}>Try again</button></section>;
  if (!state) return <section className={box}><Shimmer label="Loading college login…" rows={3} /></section>;
  const spin = (what: string) => busy === what && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />;
  return (
    <section className={`${box} space-y-4`} aria-labelledby="college-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="college-title" className="text-lg font-semibold">College email login</h2>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${state.collegeOnly ? 'bg-[var(--success-soft)] text-[var(--success-text)]' : 'bg-[var(--accent-soft)] text-[var(--on-accent-soft)]'}`}>
          {state.collegeOnly ? 'College email only' : 'Gmail still works'}
        </span>
      </div>
      {!state.ready ? <p className="rounded-lg bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">The database is not ready. Run the college login SQL in Supabase, then reload this page.</p> : <>
        {state.emailLogin === false && <p className="rounded-lg bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">Email login is off in Supabase, so nobody can log in with a college email. Open Supabase, Authentication, Sign In / Providers, Email, and switch it on.</p>}
        {state.mailNote && <p className="rounded-lg bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">Mails are not working. {state.mailNote}</p>}
        <p className="text-sm text-[var(--text-2)]">
          {state.verified} {state.verified === 1 ? 'student has' : 'students have'} a verified college email. {state.waiting} old {state.waiting === 1 ? 'account has' : 'accounts have'} not moved yet.
          {state.left !== null && ` ${state.left} free mails left today.`}
        </p>

        <details open={!state.key}>
          <summary className="cursor-pointer text-sm font-medium">1. {state.key ? 'Change the Brevo key' : 'Add the Brevo key'}</summary>
          <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run('key', { action: 'save-key', key }); }}>
            <label className="grid min-w-0 flex-1 basis-72 gap-1 text-sm">Brevo API key
              <input className={field} type="password" autoComplete="off" spellCheck={false} required value={key} onChange={(event) => setKey(event.target.value)} placeholder="xkeysib-…" />
            </label>
            <button type="submit" className={primary} disabled={Boolean(busy)}>{spin('key')} Check and save</button>
          </form>
          <p className="mt-1 text-sm text-[var(--text-2)]">In Brevo: your name at the top right, SMTP &amp; API, API Keys, Generate. It is saved on your server only, and nobody can read it here afterwards.</p>
        </details>

        <details open={state.key && !state.collegeOnly}>
          <summary className="cursor-pointer text-sm font-medium">2. Send yourself a test mail</summary>
          <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run('test', { action: 'test', from, to }); }}>
            <label className="grid min-w-0 flex-1 basis-56 gap-1 text-sm">Mails come from
              <input className={field} type="email" required value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="grid min-w-0 flex-1 basis-72 gap-1 text-sm">Your college email
              <input className={field} type="text" inputMode="email" autoCapitalize="none" required value={to} onChange={(event) => setTo(event.target.value)} placeholder="name.tapmiblr2026@learner.manipal.edu" />
            </label>
            <button type="submit" className={button} disabled={Boolean(busy) || !state.key}>{spin('test')} Send test</button>
            <button type="button" className={button} disabled={Boolean(busy) || !state.key || !to.trim()} onClick={() => void run('trace', { action: 'trace', to })}>{spin('trace')} Where is it?</button>
          </form>
        </details>

        <div className="space-y-2 border-t border-[var(--line)] pt-3">
          <p className="text-sm font-medium">3. College email only</p>
          <p className="text-sm text-[var(--text-2)]">{state.collegeOnly
            ? 'Gmail alone opens nothing. Old Gmail students sign in once, add their college email and keep everything.'
            : 'First sign up on the website with your own college email, so you know it works. Then switch this on: every Gmail account has to add a college email before it can open anything.'}</p>
          {sure ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{state.waiting} old accounts are locked until they verify. Do it now?</span>
              <button type="button" className={primary} disabled={Boolean(busy)} onClick={() => void run('switch', { action: 'college-only', on: true })}>{spin('switch')} Yes, switch on</button>
              <button type="button" className={button} disabled={Boolean(busy)} onClick={() => setSure(false)}>Not yet</button>
            </div>
          ) : state.collegeOnly
            ? <button type="button" className={button} disabled={Boolean(busy)} onClick={() => void run('switch', { action: 'college-only', on: false })}>{spin('switch')} Allow Gmail again</button>
            : <button type="button" className={primary} disabled={Boolean(busy) || !state.key || !state.verified} onClick={() => setSure(true)}>Switch on</button>}
          {!state.collegeOnly && (!state.key || !state.verified) && <p className="text-sm font-medium text-[var(--danger-text)]">{!state.key
            ? 'Locked: add the Brevo key in step 1 first.'
            : 'Locked: no student account has a verified college email yet, and test mails do not count. Sign in on the website as a student, open Settings, press Add college email, and finish with the mail you get. Then reload this page.'}</p>}
        </div>
      </>}
      {note && <p role={note.ok ? 'status' : 'alert'} className={`text-sm font-medium ${note.ok ? 'text-[var(--success-text)]' : 'text-[var(--danger-text)]'}`}>{note.text}</p>}
    </section>
  );
}
