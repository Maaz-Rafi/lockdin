'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  ArrowRight,
  Sparkles,
  AlertCircle,
  KeyRound,
  CheckCircle2,
} from 'lucide-react';
import { APP_NAME } from '@/lib/constants';

export default function LoginPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Handle Google OAuth via Supabase
  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    setError(null);

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl || supabaseUrl.includes('your-project-id')) {
      // In development / demo mode without Supabase credentials configured:
      setTimeout(() => {
        router.push('/dashboard');
      }, 600);
      return;
    }

    try {
      const { createClient } = await import('@/lib/supabase/client');
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (signInError) throw signInError;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Authentication failed';
      setError(message);
      setIsLoading(false);
    }
  };

  // Instant demo bypass for testing without live Google OAuth keys
  const handleDemoSignIn = (role: 'student' | 'admin') => {
    setIsLoading(true);
    setTimeout(() => {
      if (role === 'admin') {
        router.push('/admin');
      } else {
        router.push('/dashboard');
      }
    }, 400);
  };

  return (
    <div className="min-h-screen bg-[#111218] text-[#F1F2F4] flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[500px] h-[500px] bg-[#B6F36A]/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-20 right-1/4 w-[350px] h-[350px] bg-[#A78BFA]/5 rounded-full blur-3xl pointer-events-none" />

      {/* Brand icon */}
      <div className="text-center mb-8 relative z-10">
        <Link href="/" className="inline-flex items-center gap-2.5 mb-3 group">
          <div className="w-10 h-10 rounded-xl bg-[#B6F36A] flex items-center justify-center font-black text-black text-lg tracking-wider shadow-[0_0_20px_rgba(182,243,106,0.3)] group-hover:scale-105 transition-transform">
            L
          </div>
          <span className="font-extrabold text-2xl tracking-tight text-[#F1F2F4]">
            {APP_NAME}
          </span>
        </Link>
        <p className="text-xs text-[#9B9CAA] uppercase tracking-widest font-semibold">
          TAPMI Bengaluru • First-Year BBA
        </p>
      </div>

      {/* Card */}
      <div className="w-full max-w-md bg-[#1D1F26] border border-[#2A2C35] rounded-2xl p-6 sm:p-8 shadow-2xl relative z-10">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-[#F1F2F4] mb-1">Sign in to your Study Zone</h1>
          <p className="text-xs text-[#9B9CAA]">
            Authenticate with your university or personal Google account.
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#F87171]/10 border border-[#F87171]/30 flex items-start gap-2.5 text-xs text-[#F87171]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Primary Google Auth Button */}
        <button
          onClick={handleGoogleSignIn}
          disabled={isLoading}
          className="w-full py-3 px-4 rounded-xl bg-[#F1F2F4] hover:bg-white text-black font-bold text-xs flex items-center justify-center gap-3 transition-all shadow-md hover:shadow-lg disabled:opacity-70 disabled:cursor-not-allowed mb-4"
        >
          {/* Google G SVG */}
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
          </svg>
          <span>{isLoading ? 'Connecting...' : 'Continue with Google'}</span>
        </button>

        {/* Notice on student verification */}
        <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] text-[11px] text-[#9B9CAA] mb-6 leading-relaxed">
          <div className="flex items-center gap-1.5 font-semibold text-[#F1F2F4] mb-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#B6F36A]" />
            <span>Student Verification Rule</span>
          </div>
          Google sign-in establishes your identity. New accounts require admin approval or an invitation code to unlock restricted course materials.
        </div>

        {/* Fast-Track Demo Testing Buttons */}
        <div className="pt-4 border-t border-[#2A2C35]">
          <div className="text-[10px] font-bold text-[#9B9CAA] uppercase tracking-wider mb-2 text-center">
            Development & Evaluation Shortcuts
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleDemoSignIn('student')}
              className="px-3 py-2 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-[11px] font-semibold text-[#F1F2F4] hover:text-[#B6F36A] transition-all flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-3 h-3 text-[#B6F36A]" />
              <span>Demo Student</span>
            </button>
            <button
              onClick={() => handleDemoSignIn('admin')}
              className="px-3 py-2 rounded-lg bg-[#111218] border border-[#2A2C35] hover:border-[#A78BFA] text-[11px] font-semibold text-[#F1F2F4] hover:text-[#A78BFA] transition-all flex items-center justify-center gap-1.5"
            >
              <KeyRound className="w-3 h-3 text-[#A78BFA]" />
              <span>Demo Admin</span>
            </button>
          </div>
        </div>

        {/* Invitation code link */}
        <div className="mt-6 text-center text-xs text-[#9B9CAA]">
          Have an invitation code?{' '}
          <Link href="/access-pending" className="text-[#B6F36A] hover:underline font-semibold">
            Redeem Invitation
          </Link>
        </div>
      </div>
    </div>
  );
}

