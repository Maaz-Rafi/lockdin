'use client';
import Link from 'next/link';
import { BrandMark } from '@/components/layout/BrandMark';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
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
    <section className="w-full max-w-md rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-8 space-y-5">
      <div className="flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2 text-[#B6F36A] font-extrabold"><BrandMark />LOCKD.IN</Link>
        <ThemeToggle />
      </div>
      <h1 className="text-2xl font-bold tracking-[-0.02em]">Student sign-in</h1>
      <p className="text-sm text-[#9B9CAA]">Sign in with Google to access the free study materials. Premium materials and the Study Companion require a subscription.</p>
      {message && <p role="alert" className="text-sm text-[#FF826C]">{message}</p>}
      <button onClick={login} disabled={loading || !googleEnabled} className="w-full p-3 rounded-lg border border-[#D9DCE5] bg-white text-black font-bold hover:bg-[#F6F7F9] transition-colors disabled:opacity-50">{loading ? 'Connecting…' : 'Continue with Google'}</button>
      {!googleEnabled && <p className="text-sm text-[#FBBF24]">Google sign-in has not been configured. Please contact the website administrator.</p>}
      <div className="flex items-center justify-between text-xs pt-2 border-t border-[#2A2C35]">
        <Link href="/admin-login" className="text-[#A78BFA] hover:underline">Admin sign-in</Link>
        <div className="flex items-center gap-3">
          <Link href="/privacy" className="text-[#9B9CAA] hover:text-[#F1F2F4] hover:underline">Privacy</Link>
          <Link href="/terms" className="text-[#9B9CAA] hover:text-[#F1F2F4] hover:underline">Terms</Link>
        </div>
      </div>
    </section>
  </main>;
}
