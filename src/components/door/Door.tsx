'use client';

import { useState } from 'react';
import { nameFrom, readCollegeEmail } from '@/lib/auth/college-email.mjs';
import { knock, problem } from './api';
import { door, DoorScene } from './DoorScene';
import { CheckOutlook, DoorFoot, EmailField, Go, GoogleButton, PasswordField, Problem } from './parts';

type Mode = 'signup' | 'login';
const NOTES: Record<string, string> = {
  session: 'You were logged out. Log in again to continue.',
  google: 'Google sign-in did not finish. Please try again.',
  moved: 'This account has moved to its college email. Log in with that one, not Gmail.',
};

/** What Lockie says about what is typed so far. */
function mouth(mode: Mode, name: string, email: string, sent: boolean, stamped: boolean) {
  const first = name.trim().split(/\s+/)[0];
  const college = readCollegeEmail(email);
  if (stamped) return 'Stamped. Get in, we are studying.';
  if (sent) return 'Mail sent. Go check Outlook, I will guard your spot 🫡';
  if (/@(gmail|yahoo|hotmail|outlook|icloud|rediffmail)\./i.test(email)) return 'Gmail? Bestie, this party is TAPMI only 💀';
  if (/@.+\.[a-z]{2,}$/i.test(email.trim()) && !college) return 'Never seen that email in my life. College one, please.';
  if (college && mode === 'login') return `${nameFrom(college.first)}? Thought you ghosted us.`;
  if (college) return `Batch of ${college.year}. Okay, you might be real 👀`;
  if (mode === 'login') return 'Back for more? Respect.';
  if (first.length > 1) return `${first}, huh. Anyone can say that. Email?`;
  return 'No pass, no entry. I do not make the rules. Okay, I do.';
}

export function Door({ start, college, collegeOnly, googleEnabled, error }: {
  start: Mode; college: boolean; collegeOnly: boolean; googleEnabled: boolean; error?: string;
}) {
  const [mode, setMode] = useState<Mode>(start);
  const [byLink, setByLink] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');
  const [stamped, setStamped] = useState(false);
  const [note, setNote] = useState(error ? NOTES[error] ?? NOTES.google : '');

  const mine = readCollegeEmail(email);
  const pick = (next: Mode) => {
    setMode(next); setNote(''); setByLink(false); setPassword('');
    window.history.replaceState(null, '', `/${next}`);
  };
  const enter = (to: string) => {
    setStamped(true);
    setTimeout(() => window.location.assign(to), 900);
  };
  const mail = async () => {
    const reply = await knock<{ email: string }>(mode === 'signup' ? { action: 'signup', name, email, password } : { action: 'link', email });
    setSent(reply.email);
  };
  const submit = async () => {
    setBusy(true); setNote('');
    try {
      if (mode === 'login' && !byLink) enter((await knock({ action: 'password', email, password })).to);
      else await mail();
    } catch (reason) { setNote(problem(reason)); }
    setBusy(false);
  };

  const shown = name.trim() || (mine ? nameFrom(mine.first) : '');
  return (
    <DoorScene shout={stamped ? 'You’re in.' : sent ? 'Hold up.' : mode === 'login' ? 'Back already?' : 'ID please.'}
      says={college ? mouth(mode, name, email, Boolean(sent), stamped) : 'Door is getting a new lock. Use Google for now.'} mood={sent ? 'laptop' : 'front'}
      pass={{ name: shown, year: mine?.year ?? '', email: mine?.email, stamp: stamped ? 'ok' : 'none' }}>
      {!college ? (
        <div className={door.form}>
          <h1 className={door.title}>Student sign-in</h1>
          <p className={door.lead}>{collegeOnly ? 'The mail service is taking a nap, so nobody new can verify right now. Please try again in a while.' : 'Sign in with Google to open your study zone.'}</p>
          <Problem text={note} />
          {!collegeOnly && <GoogleButton label="Continue with Google" off={!googleEnabled} />}
          {!collegeOnly && !googleEnabled && <p className={door.lead}>Google sign-in is off right now. Please contact the website administrator.</p>}
          <DoorFoot />
        </div>
      ) : sent ? (
        <CheckOutlook email={sent} onIn={enter} again={mail} onBack={() => { setSent(''); setNote(''); }} />
      ) : (
        <div className={door.form}>
          <div className={door.tabs} role="group" aria-label="Sign up or log in">
            <button type="button" aria-pressed={mode === 'signup'} onClick={() => pick('signup')}>Sign up</button>
            <button type="button" aria-pressed={mode === 'login'} onClick={() => pick('login')}>Log in</button>
          </div>
          <div className={door.fieldset}>
            <h1 className={door.title}>{mode === 'signup' ? 'Get your pass' : 'Show your pass'}</h1>
            <p className={door.lead}>{mode === 'signup' ? 'TAPMI Bengaluru students only. Your college email is the ID.'
              : byLink ? 'We mail you a link that logs you straight in. No password needed.' : 'Same college email you signed up with.'}</p>
          </div>
          <Problem text={note} />
          <form className={door.fieldset} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
            {mode === 'signup' && (
              <label className={door.field}><span>Name</span>
                <input className={door.input} autoComplete="name" required minLength={2} maxLength={60} placeholder="What do friends call you?" value={name} onChange={(event) => setName(event.target.value)} />
              </label>
            )}
            <EmailField value={email} onChange={setEmail} wrong={Boolean(note) && !mine} />
            {mode === 'signup' && <PasswordField value={password} onChange={setPassword} note="Optional" isNew hint="At least 8 characters. Set one and you never wait for a login mail. Skip it and every login needs one." />}
            {mode === 'login' && !byLink && <PasswordField value={password} onChange={setPassword} />}
            <Go busy={busy || stamped}>{mode === 'signup' ? 'Let me in' : byLink ? 'Mail me a link' : 'Log in'}</Go>
          </form>
          {mode === 'login' && (byLink
            ? <button type="button" className={door.link} onClick={() => { setByLink(false); setNote(''); }}>Use my password instead</button>
            : <button type="button" className={door.plain} onClick={() => { setByLink(true); setNote(''); }}>No password or forgot it? Get a link</button>)}
          {mode === 'signup' && <p className={door.lead}>We mail a link to your Outlook to check it is you. Not opened in 2 hours? Nothing is kept.</p>}
          {googleEnabled && (
            <div className={door.old}>
              <p><b>Used Gmail here before?</b> {collegeOnly ? 'Sign in with it once and add your college email. XP, notes and LOCKD+ come along.' : 'It still works for now. Add your college email in Settings, everything comes along.'}</p>
              <GoogleButton label="Bring my old account" />
            </div>
          )}
          <DoorFoot />
        </div>
      )}
    </DoorScene>
  );
}
