'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DoorError, knock, problem } from './api';
import { door, DoorScene } from './DoorScene';
import { Go, PasswordField, Problem } from './parts';

type Peek = { state: 'used' | 'expired' } | { state: 'ok'; kind: 'enter' | 'move'; email: string; name: string; year: string; elsewhere: boolean; askPassword: boolean };

/** Opening the mail link lands here. Only the button uses the link up, so mail scanners cannot spoil it. */
export function VerifyDoor({ token, link }: { token: string; link: Peek }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [stamped, setStamped] = useState(false);
  const [error, setError] = useState('');
  const [dead, setDead] = useState(link.state !== 'ok');
  const pass = link.state === 'ok' ? { name: link.name, year: link.year, email: link.email } : { name: '', year: '' };

  if (dead || link.state !== 'ok') return (
    <DoorScene shout="Nope." says={link.state === 'used' ? 'This link was already used. One pass, one entry.' : 'This link is older than my jokes. Get a fresh one.'} pass={{ ...pass, stamp: 'none' }}>
      <div className={door.form}>
        <h1 className={door.title}>{link.state === 'used' ? 'Link already used' : 'Link not valid any more'}</h1>
        <p className={door.lead}>A link works once and for 2 hours. If you used it already, you are probably logged in.</p>
        <Link className={door.go} href="/login">Get a new link</Link>
        <Link className={door.plain} href="/dashboard">I am logged in, open my dashboard</Link>
      </div>
    </DoorScene>
  );
  if (link.elsewhere) return (
    <DoorScene shout="Wrong door." says="You started this somewhere else. Go back there." pass={{ ...pass, stamp: 'none' }}>
      <div className={door.form}>
        <h1 className={door.title}>Finish where you started</h1>
        <p className={door.lead}>To keep old accounts safe, this link only works in the browser where you signed in with Gmail. Open that one and type the 6-digit code from this mail.</p>
        <p className={door.lead}>Did not ask for this? Close the page. Nothing happens.</p>
      </div>
    </DoorScene>
  );
  return (
    <DoorScene shout={stamped ? 'You’re in.' : 'Looks legit.'} says={stamped ? 'Stamped. Get in, we are studying.' : 'Tap the button and I will stamp it.'} pass={{ ...pass, stamp: stamped ? 'ok' : 'none' }}>
      <form className={door.form} onSubmit={async (event) => {
        event.preventDefault(); setBusy(true); setError('');
        try {
          const { to } = await knock({ action: 'open', token, password });
          setStamped(true);
          setTimeout(() => window.location.assign(to), 1100);
        } catch (reason) {
          if (reason instanceof DoorError && reason.code === 'LINK') setDead(true);
          setError(problem(reason));
          setBusy(false);
        }
      }}>
        <h1 className={door.title}>{link.name ? `One tap, ${link.name.split(' ')[0]}` : 'One tap left'}</h1>
        <p className={door.lead}>This proves <b>{link.email}</b> is yours{link.kind === 'move' ? ' and moves your old account to it.' : ' and logs you in on this device.'}</p>
        {link.askPassword && <PasswordField value={password} onChange={setPassword} isNew label="Set a password" note="Optional" hint="You signed up on another device, so set it here once more, or skip it." />}
        <Problem text={error} />
        <Go busy={busy}>Stamp my pass</Go>
      </form>
    </DoorScene>
  );
}
