'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  KeyRound,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';

export default function JoinBattleRoomPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();

    if (cleanCode.length < 4) {
      setError('Please enter a valid room code (4 to 6 characters).');
      return;
    }

    router.push(`/arena/${cleanCode}`);
  };

  return (
    <PageShell>
      <div className="max-w-md mx-auto space-y-6">
        <div className="flex items-center gap-2 text-xs text-[#9B9CAA]">
          <Link href="/arena" className="hover:text-[#F1F2F4] flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Battle Lobby</span>
          </Link>
          <span>/</span>
          <span className="text-[#F1F2F4] font-semibold">Join Match</span>
        </div>

        <div className="p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] shadow-2xl space-y-6">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#A78BFA] uppercase mb-1">
              <KeyRound className="w-3.5 h-3.5" />
              <span>Invitation Entry</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#F1F2F4]">
              Join Live 1v1 Battle
            </h1>
            <p className="text-xs text-[#9B9CAA]">
              Enter the room code sent by your host to join the synchronized waiting lobby.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-[#F87171]/10 border border-[#F87171]/30 flex items-center gap-2 text-xs text-[#F87171]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label className="text-[11px] font-semibold text-[#9B9CAA] block mb-1.5">
                Room Invitation Code
              </label>
              <input
                type="text"
                placeholder="e.g. TAP101"
                maxLength={8}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setError(null);
                }}
                className="w-full bg-[#111218] border border-[#2A2C35] focus:border-[#B6F36A] rounded-xl px-4 py-3 text-lg font-black font-mono tracking-widest text-[#B6F36A] uppercase text-center focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!code.trim()}
              className="w-full py-3 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(182,243,106,0.3)] disabled:opacity-50"
            >
              <span>Enter Match Room</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="p-3.5 rounded-xl bg-[#111218] border border-[#2A2C35] text-[11px] text-[#9B9CAA] space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-[#F1F2F4]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#B6F36A]" />
              <span>Two-Player Limit</span>
            </div>
            <div>Only 2 authenticated students can participate in a 1v1 battle match.</div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

