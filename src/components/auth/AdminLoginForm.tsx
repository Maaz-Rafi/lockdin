'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BrandMark } from '@/components/layout/BrandMark';
import { ThemeToggle } from '@/components/layout/ThemeToggle';

export function AdminLoginForm({ passwordEnabled, googleEnabled, error }: { passwordEnabled: boolean; googleEnabled: boolean; error?: string }) {
  const [message, setMessage] = useState(error === 'forbidden' ? 'This Google account does not have admin access.' : error ? 'Google sign-in did not complete. Try again or use your admin password.' : '');
  const [loading, setLoading] = useState(false);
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
    <section className="w-full max-w-md rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-8 space-y-5">
      <div className="flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2 text-[#B6F36A] font-extrabold"><BrandMark />LOCKD.IN</Link>
        <ThemeToggle />
      </div>
      <h1 className="text-2xl font-bold tracking-[-0.02em]">Admin sign-in</h1>
      <p className="text-sm text-[#9B9CAA]">Use your authorized Google account or your separate admin password.</p>
      {message && <p role="alert" className="text-sm text-[#FF826C]">{message}</p>}
      <button type="button" onClick={google} disabled={loading || !googleEnabled} className="w-full rounded-lg border border-[#D9DCE5] bg-white text-black p-3 font-semibold hover:bg-[#F6F7F9] transition-colors disabled:opacity-50">Continue with Google</button>
      {!googleEnabled && <p className="text-xs text-[#9B9CAA]">Google sign-in is not configured yet.</p>}
      <form onSubmit={login} className="space-y-3">
        <label htmlFor="admin-password" className="block text-sm">Admin password</label>
        <input id="admin-password" name="password" type="password" autoComplete="current-password" required maxLength={256} disabled={!passwordEnabled || loading} className="w-full rounded-lg border border-[#2A2C35] bg-[#111218] p-3" />
        <button disabled={loading || !passwordEnabled} className="w-full rounded-lg bg-[#B6F36A] text-black p-3 font-bold disabled:opacity-50">{loading ? 'Signing in…' : 'Unlock admin panel'}</button>
      </form>
      {!passwordEnabled && <p className="text-sm text-[#9B9CAA]">The admin password has not been set. The website owner must run <code>npm run admin:password</code> in the local project terminal.</p>}
      <Link href="/login" className="block text-sm text-[#A78BFA]">Student sign-in</Link>
    </section>
  </main>;
}
