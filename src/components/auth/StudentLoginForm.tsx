'use client';
import Link from 'next/link';
import { BrandMark } from '@/components/layout/BrandMark';
import { useState } from 'react';

export function StudentLoginForm({ googleEnabled, error }: { googleEnabled: boolean; error?: string }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(error ? error === 'session' ? 'Please sign in to continue.' : 'Google sign-in did not complete. Please try again.' : '');
  async function login() {
    setLoading(true); setMessage('');
    try {
      const response = await fetch('/api/auth/student/google', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Sign-in failed.');
      window.location.assign(data.url);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Sign-in failed.'); setLoading(false); }
  }
  return <main className="min-h-screen flex items-center justify-center px-4 py-12">
    <section className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-8 space-y-5">
      <Link href="/" className="inline-flex items-center gap-2 text-[var(--accent-text)] font-extrabold"><BrandMark />LOCKD.IN</Link>
      <h1 className="text-2xl font-bold">Student sign-in</h1>
      <p className="text-sm text-[var(--text-2)]">Sign in with Google to access the free study materials. Premium materials and the Study Companion require a subscription.</p>
      {message && <p role="alert" className="text-sm text-[var(--danger)]">{message}</p>}
      <button onClick={login} disabled={loading || !googleEnabled} className="w-full p-3 rounded-lg bg-white text-black font-bold disabled:opacity-50">{loading ? 'Connecting…' : 'Continue with Google'}</button>
      {!googleEnabled && <p className="text-sm text-[var(--warning-text)]">Google sign-in has not been configured. Please contact the website administrator.</p>}
      <div className="flex items-center justify-between text-sm">
        <Link href="/admin-login" className="text-[var(--accent-text)] hover:underline">Admin sign-in</Link>
        <Link href="/privacy" className="text-[var(--text-2)] hover:text-[var(--text)] hover:underline">Privacy Policy</Link>
      </div>
    </section>
  </main>;
}
