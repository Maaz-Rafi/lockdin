'use client';

import Link from 'next/link';
import { useState } from 'react';
import { readCollegeEmail } from '@/lib/auth/college-email.mjs';
import { knock, problem } from './api';
import { door, DoorScene } from './DoorScene';
import { CheckOutlook, EmailField, Go, Problem } from './parts';

/** For students who signed in with their old Gmail account. */
export function MoveDoor({ name, gmail, early = false }: { name: string; gmail: string; /** Still allowed in with Gmail. */ early?: boolean }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);
  const [stamped, setStamped] = useState(false);
  const [error, setError] = useState('');
  const mine = readCollegeEmail(email);
  const mail = async () => setSent((await knock<{ email: string }>({ action: 'move', email })).email);
  const leave = async () => {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error();
      window.location.replace('/login');
    } catch { setError('Logging out failed. Please try again.'); }
  };
  return (
    <DoorScene shout={stamped ? 'You’re in.' : sent ? 'Hold up.' : 'New rules.'} mood={sent ? 'laptop' : 'front'}
      says={stamped ? 'Stamped. All your stuff came along.' : sent ? 'Mail sent. Go check Outlook, I will guard your stuff 🫡' : 'Gmail is out, college email is in. Your XP is safe, relax.'}
      pass={{ name, year: mine?.year ?? '', email: mine?.email, stamp: stamped ? 'ok' : 'none' }}>
      {sent ? (
        <CheckOutlook email={sent} again={mail} onBack={() => setSent('')} onIn={(to) => { setStamped(true); setTimeout(() => window.location.assign(to), 900); }} />
      ) : (
        <div className={door.form}>
          <h1 className={door.title}>Add your college email</h1>
          <p className={door.lead}>{early ? 'Gmail login ends soon.' : 'LOCKD.IN is now only for TAPMI Bengaluru students.'} Verify your college email once and this account stays yours: XP, notes, streaks and LOCKD+.</p>
          <Problem text={error} />
          <form className={door.fieldset} onSubmit={async (event) => {
            event.preventDefault(); setBusy(true); setError('');
            try { await mail(); } catch (reason) { setError(problem(reason)); }
            setBusy(false);
          }}>
            <EmailField value={email} onChange={setEmail} wrong={Boolean(error) && !mine} />
            <Go busy={busy}>Verify me</Go>
          </form>
          <p className={door.lead}>Already signed up fresh with that college email? This older account takes its place, unless the new one has LOCKD+.</p>
          <div className={door.old}>
            <p>Signed in as <b>{gmail}</b></p>
            {early ? <Link className={door.plain} href="/dashboard">Later, back to my dashboard</Link>
              : <button type="button" className={door.plain} onClick={() => void leave()}>Not mine, log out</button>}
          </div>
        </div>
      )}
    </DoorScene>
  );
}
