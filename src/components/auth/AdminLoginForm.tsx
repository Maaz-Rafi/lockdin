'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { BrandMark } from '@/components/layout/BrandMark';

const noSubscription = () => () => {};

export function AdminLoginForm({ passwordEnabled, googleEnabled, error }: { passwordEnabled: boolean; googleEnabled: boolean; error?: string }) {
  const [message, setMessage] = useState(error === 'forbidden' ? 'This Google account does not have admin access.' : error ? 'Google sign-in did not complete. Try again or use your admin password.' : '');
  const [loading, setLoading] = useState(false);
  // Until the page is interactive the browser would submit this form itself and put the password in the address.
  const ready = useSyncExternalStore(noSubscription, () => true, () => false);
  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    setLoading(true); setMessage('');
    try {
      const response = await fetch('/api/auth/admin/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Sign-in failed.');
      // A full navigation discards prefetched page state after changing the session.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/admin');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign-in failed.'); setLoading(false); }
  }
  async function google() {
    setLoading(true); setMessage('');
    try {
      const response = await fetch('/api/auth/admin/google', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Google sign-in failed.');
      window.location.assign(data.url);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign-in failed.'); setLoading(false); }
  }
  return <main className="min-h-screen flex items-center justify-center px-4 py-12">
    <section className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-8 space-y-5">
      <Link href="/" className="inline-flex items-center gap-2 text-[var(--accent-text)] font-extrabold"><BrandMark />LOCKD.IN</Link>
      <h1 className="text-2xl font-bold">Admin sign-in</h1>
      <p className="text-sm text-[var(--text-2)]">Use your authorized Google account or your separate admin password.</p>
      {message && <p role="alert" className="text-sm text-[var(--danger)]">{message}</p>}
      <button type="button" onClick={google} disabled={loading || !googleEnabled} className="w-full rounded-lg bg-white text-[var(--on-accent)] p-3 font-semibold disabled:opacity-50">Continue with Google</button>
      {!googleEnabled && <p className="text-xs text-[var(--text-2)]">Google sign-in is not configured yet.</p>}
      <form method="post" onSubmit={login} className="space-y-3">
        <label htmlFor="admin-password" className="block text-sm">Admin password</label>
        <input id="admin-password" name="password" type="password" autoComplete="current-password" required maxLength={256} disabled={!passwordEnabled || loading} className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3" />
        <button disabled={!ready || loading || !passwordEnabled} className="w-full rounded-lg bg-[var(--accent)] text-[var(--on-accent)] p-3 font-bold disabled:opacity-50">{loading ? 'Signing in…' : 'Unlock admin panel'}</button>
      </form>
      {!passwordEnabled && <p className="text-sm text-[var(--text-2)]">The admin password has not been set. The website owner must run <code>npm run admin:password</code> in the local project terminal.</p>}
      <Link href="/login" className="block text-sm text-[var(--accent-text)]">Student sign-in</Link>
    </section>
  </main>;
}
