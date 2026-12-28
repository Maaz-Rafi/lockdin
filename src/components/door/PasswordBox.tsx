'use client';

import { useState } from 'react';
import { buttonClass, panelClass } from '@/components/experience/ui';
import { knock, problem } from './api';

/** Set or change the password in Settings. */
export function PasswordBox() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <section className={panelClass}>
      <h2 className="font-semibold">Password</h2>
      <p className="text-sm text-[var(--text-2)]">With a password you can log in without waiting for a mail. A new one replaces the old one and logs out your other devices.</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
        event.preventDefault(); setBusy(true); setNote(null);
        try {
          await knock({ password }, '/api/student/password');
          setPassword('');
          setNote({ ok: true, text: 'Password saved. Use it next time you log in.' });
        } catch (error) { setNote({ ok: false, text: problem(error) }); }
        setBusy(false);
      }}>
        <label className="grid min-w-0 flex-1 basis-56 gap-1 text-sm font-medium">New password
          <input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] px-3 text-sm focus:border-[var(--accent)] focus:outline-none" />
        </label>
        <button type="submit" disabled={busy} className={buttonClass}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
      {note && <p role={note.ok ? 'status' : 'alert'} className={`text-sm ${note.ok ? 'text-[var(--success-text)]' : 'text-[var(--danger-text)]'}`}>{note.text}</p>}
    </section>
  );
}
