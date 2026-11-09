'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Clock,
  ShieldAlert,
  CheckCircle2,
  KeyRound,
  ArrowRight,
  LogOut,
  Mail,
} from 'lucide-react';
import { APP_NAME } from '@/lib/constants';

export default function AccessPendingPage() {
  const router = useRouter();
  const [inviteCode, setInviteCode] = useState('');
  const [redeemStatus, setRedeemStatus] = useState<string | null>(null);
  const [isRedeeming, setIsRedeeming] = useState(false);

  const handleRedeem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;

    setIsRedeeming(true);
    setRedeemStatus(null);

    // Simulated redemption (or API call if Supabase is connected)
    setTimeout(() => {
      setIsRedeeming(false);
      setRedeemStatus('success');
      setTimeout(() => {
        router.push('/dashboard');
      }, 1000);
    }, 700);
  };

  return (
    <div className="min-h-screen bg-[#111218] text-[#F1F2F4] flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-lg bg-[#1D1F26] border border-[#2A2C35] rounded-2xl p-6 sm:p-8 shadow-2xl">
        {/* Status icon */}
        <div className="w-12 h-12 rounded-2xl bg-[#FBBF24]/10 border border-[#FBBF24]/30 flex items-center justify-center text-[#FBBF24] mb-4">
          <Clock className="w-6 h-6 animate-pulse" />
        </div>

        <h1 className="text-2xl font-extrabold text-[#F1F2F4] mb-2">Student Verification Pending</h1>
        <p className="text-xs text-[#9B9CAA] mb-6 leading-relaxed">
          Your Google account has been successfully authenticated. However, access to TAPMI BBA course materials, note vaults, and live battle arenas is strictly restricted to enrolled students.
        </p>

        {/* Verification Status Box */}
        <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] mb-6 space-y-2 text-xs">
          <div className="flex justify-between items-center text-[#9B9CAA]">
            <span>Account Role:</span>
            <span className="font-semibold text-[#F1F2F4]">Student (Provisional)</span>
          </div>
          <div className="flex justify-between items-center text-[#9B9CAA]">
            <span>Access Status:</span>
            <span className="font-semibold text-[#FBBF24] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#FBBF24] animate-ping" />
              Awaiting Admin Approval
            </span>
          </div>
          <div className="flex justify-between items-center text-[#9B9CAA]">
            <span>Institution:</span>
            <span className="font-semibold text-[#F1F2F4]">TAPMI Bengaluru</span>
          </div>
        </div>

        {/* Instant Invite Code Redemption Form */}
        <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#B6F36A]/30 mb-6">
          <div className="flex items-center gap-2 mb-2 text-xs font-bold text-[#B6F36A]">
            <KeyRound className="w-4 h-4" />
            <span>Have an Invitation Code?</span>
          </div>
          <p className="text-[11px] text-[#9B9CAA] mb-3">
            If you received a single-use onboarding code from a course moderator, enter it below for immediate activation.
          </p>

          <form onSubmit={handleRedeem} className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. TAPMI-BBA-2026"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                className="flex-1 bg-[#111218] border border-[#2A2C35] focus:border-[#B6F36A] rounded-lg px-3 py-2 text-xs text-[#F1F2F4] uppercase font-mono tracking-wider focus:outline-none"
              />
              <button
                type="submit"
                disabled={isRedeeming || !inviteCode.trim()}
                className="px-4 py-2 rounded-lg bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-colors disabled:opacity-50"
              >
                {isRedeeming ? 'Verifying...' : 'Activate'}
              </button>
            </div>

            {redeemStatus === 'success' && (
              <div className="p-2 rounded-lg bg-[#4ADE80]/10 border border-[#4ADE80]/30 text-xs text-[#4ADE80] flex items-center gap-2 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>Invitation verified! Redirecting to your Study Zone...</span>
              </div>
            )}
          </form>
        </div>

        {/* Action buttons */}
        <div className="flex items-center justify-between text-xs pt-2">
          <Link
            href="/login"
            className="text-[#9B9CAA] hover:text-[#F1F2F4] flex items-center gap-1.5 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out / Switch account</span>
          </Link>
          <Link
            href="/dashboard"
            className="text-[#B6F36A] font-semibold hover:underline flex items-center gap-1"
          >
            <span>Preview Demo Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

