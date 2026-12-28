'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { readCollegeEmail } from '@/lib/auth/college-email.mjs';
import { DoorError, knock, problem } from './api';
import { door } from './DoorScene';

export function Problem({ text }: { text: string }) {
  return text ? <p role="alert" className={door.error}>{text}</p> : null;
}

export function Go({ busy, children }: { busy: boolean; children: string }) {
  return <button type="submit" className={door.go} disabled={busy}>{busy && <LoaderCircle size={24} className="animate-spin" aria-hidden="true" />}{children}</button>;
}

export function EmailField({ value, onChange, wrong }: { value: string; onChange: (value: string) => void; wrong: boolean }) {
  const short = value.trim() && !value.includes('@') ? readCollegeEmail(value) : null;
  return (
    <label className={door.field}><span>College email</span>
      <input className={door.input} type="text" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={120}
        placeholder="name.tapmiblr2026@learner.manipal.edu" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={wrong || undefined} />
      {short && <small>We will use {short.email}</small>}
    </label>
  );
}

export function PasswordField({ value, onChange, label = 'Password', note, hint, isNew = false }: {
  value: string; onChange: (value: string) => void; label?: string; note?: string; hint?: string; isNew?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className={door.field}><span><label htmlFor="door-password">{label}</label>{note && <i>{note}</i>}</span>
      <div className={door.secret}>
        <input id="door-password" className={door.input} type={shown ? 'text' : 'password'} autoComplete={isNew ? 'new-password' : 'current-password'} minLength={isNew ? 8 : undefined} maxLength={72}
          value={value} onChange={(event) => onChange(event.target.value)} />
        <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'}>{shown ? 'Hide' : 'Show'}</button>
      </div>
      {hint && <small>{hint}</small>}
    </div>
  );
}

/** Seconds before another mail can be asked for. The college mail server is often a few minutes slow. */
const PATIENCE = 120;

/** After the mail went out: open it, or type the code that is in it. */
export function CheckOutlook({ email, onIn, onBack, again }: { email: string; onIn: (to: string) => void; onBack: () => void; again: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [resent, setResent] = useState(false);
  const [wait, setWait] = useState(PATIENCE);
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setWait((left) => left - 1), 1000);
    return () => clearInterval(timer);
  }, [waiting]);
  const run = async (what: string, work: () => Promise<void>) => {
    setBusy(what); setError('');
    try { await work(); } catch (reason) {
      setError(problem(reason));
      if (reason instanceof DoorError && reason.code === 'CODE') setCode('');
    }
    setBusy('');
  };
  return (
    <div className={door.form}>
      <h1 className={door.title}>Check your Outlook</h1>
      <p className={door.lead}>We sent a link to <b>{email}</b>. College mail is slow: give it up to 5 minutes, and peek in Junk too. The link works for 2 hours.</p>
      <a className={door.plain} href="https://outlook.office.com/mail/" target="_blank" rel="noreferrer">Open Outlook</a>
      <Problem text={error} />
      <form className={door.fieldset} onSubmit={(event) => { event.preventDefault(); void run('code', async () => onIn((await knock({ action: 'code', code })).to)); }}>
        <label className={door.field}>Mail open on another device? Type the 6-digit code from it
          <input className={`${door.input} ${door.code}`} inputMode="numeric" autoComplete="one-time-code" maxLength={7} required value={code}
            onChange={(event) => setCode(event.target.value.replace(/[^\d ]/g, ''))} />
        </label>
        <Go busy={busy === 'code'}>Stamp my pass</Go>
      </form>
      <div className={door.row}>
        <button type="button" className={door.link} disabled={Boolean(busy) || waiting} onClick={() => void run('again', async () => { await again(); setResent(true); setCode(''); setWait(PATIENCE); })}>
          {busy === 'again' ? 'Sending…' : waiting ? `Send it again in ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}` : 'Send it again'}
        </button>
        <button type="button" className={door.link} onClick={onBack}>Wrong email?</button>
      </div>
      {resent && <p className={door.lead} role="status">Sent again. Whichever mail lands first, its code works.</p>}
    </div>
  );
}

export function GoogleButton({ label, off = false }: { label: string; off?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <button type="button" className={door.plain} disabled={busy || off} onClick={async () => {
        setBusy(true); setError('');
        try { window.location.assign((await knock<{ url: string }>({}, '/api/auth/student/google')).url); }
        catch (reason) { setError(problem(reason)); setBusy(false); }
      }}>{busy ? 'Connecting…' : label}</button>
      <Problem text={error} />
    </>
  );
}

export function DoorFoot() {
  return <nav className={door.foot} aria-label="More"><Link href="/privacy">Privacy policy</Link><Link href="/admin-login">Admin sign-in</Link></nav>;
}
