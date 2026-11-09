'use client';

import React from 'react';
import Link from 'next/link';
import {
  Swords,
  Plus,
  KeyRound,
  Trophy,
  Clock,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Flame,
  Award,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';

export default function ArenaLobbyPage() {
  return (
    <PageShell>
      <div className="space-y-6">
        {/* Arena Header */}
        <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-[#172013] via-[#1D1F26] to-[#1D1F26] border border-[#B6F36A]/40 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#B6F36A]/10 rounded-full blur-3xl pointer-events-none" />
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#B6F36A]/15 border border-[#B6F36A]/30 text-[11px] font-bold text-[#B6F36A] mb-3 uppercase tracking-wider">
                <Swords className="w-3.5 h-3.5" />
                <span>Synchronized 1v1 Arena</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
                Battle Arena
              </h1>
              <p className="text-xs sm:text-sm text-[#9B9CAA] mt-2 max-w-xl leading-relaxed">
                Compete head-to-head against classmates in real-time syllabus duels. Server-enforced 30-second timers, instant grading, and verified match points.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <Link
                href="/arena/create"
                className="px-5 py-3 rounded-xl bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-[0_0_20px_rgba(182,243,106,0.3)]"
              >
                <Plus className="w-4 h-4" />
                <span>Create Private Room</span>
              </Link>
              <Link
                href="/arena/join"
                className="px-5 py-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-semibold text-[#F1F2F4] hover:text-[#B6F36A] transition-colors flex items-center justify-center gap-2"
              >
                <KeyRound className="w-4 h-4" />
                <span>Join with Code</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Signature Match Spotlight */}
        <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#B6F36A] uppercase tracking-wider flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#FF826C]" />
              Official Semester 1 Match Scenario
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30">
              READY TO DUEL
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs">
            <div>
              <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Subject</div>
              <div className="font-bold text-[#F1F2F4] mt-0.5">Financial Accounting</div>
              <div className="text-[10px] text-[#9B9CAA]">BBA101 • Unit 1</div>
            </div>
            <div>
              <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Topic Focus</div>
              <div className="font-bold text-[#F1F2F4] mt-0.5">Journal Entries</div>
              <div className="text-[10px] text-[#9B9CAA]">10 Seeded MCQs</div>
            </div>
            <div>
              <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Difficulty & Timer</div>
              <div className="font-bold text-[#FBBF24] mt-0.5">Medium</div>
              <div className="text-[10px] text-[#9B9CAA]">30s / question • 1,000 Max Pts</div>
            </div>
            <div className="flex items-center">
              <Link
                href="/arena/create?subject=accounting&topic=Journal%20Entries"
                className="w-full py-2.5 rounded-lg bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-all flex items-center justify-center gap-1.5 shadow-sm"
              >
                <span>Launch This Match</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* 2-Column Bento: Live Rooms & Personal Battle History */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Open / Waiting Rooms */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#F1F2F4] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#A78BFA]" />
                <span>Open Battle Lobbies Waiting for Player 2</span>
              </h2>
              <span className="text-xs text-[#9B9CAA]">1 active room</span>
            </div>

            <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A]/50 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-[#B6F36A]/10 border border-[#B6F36A]/20 flex items-center justify-center font-bold text-xs text-[#B6F36A]">
                  1v1
                </div>
                <div>
                  <div className="font-bold text-sm text-[#F1F2F4]">Accounting: Journal Entries</div>
                  <div className="text-[11px] text-[#9B9CAA]">
                    Host: <span className="text-[#F1F2F4] font-semibold">Karan_BBA</span> • Room:{' '}
                    <span className="font-mono text-[#B6F36A]">TAP101</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right text-[11px] text-[#9B9CAA] hidden sm:block">
                  <div>10 Questions</div>
                  <div>30s / question</div>
                </div>
                <Link
                  href="/arena/TAP101"
                  className="px-4 py-2 rounded-xl bg-[#B6F36A] text-black font-bold text-xs hover:bg-[#B6F36A]/90 transition-colors"
                >
                  Join Lobby
                </Link>
              </div>
            </div>
          </div>

          {/* Right Col: Personal Battle Stats */}
          <div className="space-y-4">
            <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#F1F2F4] flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-[#FBBF24]" />
                  <span>Your Gladiator Record</span>
                </h3>
                <span className="text-[10px] text-[#9B9CAA]">Sem 1</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35]">
                  <div className="text-lg font-black text-[#4ADE80]">6</div>
                  <div className="text-[9px] uppercase font-bold text-[#9B9CAA]">Wins</div>
                </div>
                <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35]">
                  <div className="text-lg font-black text-[#F87171]">2</div>
                  <div className="text-[9px] uppercase font-bold text-[#9B9CAA]">Losses</div>
                </div>
                <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35]">
                  <div className="text-lg font-black text-[#FBBF24]">1</div>
                  <div className="text-[9px] uppercase font-bold text-[#9B9CAA]">Ties</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs space-y-1">
                <div className="flex justify-between text-[#9B9CAA]">
                  <span>Win Rate:</span>
                  <span className="font-bold text-[#B6F36A]">75%</span>
                </div>
                <div className="flex justify-between text-[#9B9CAA]">
                  <span>Daily Battle XP:</span>
                  <span className="font-bold text-[#F1F2F4]">150 / 200 XP</span>
                </div>
              </div>

              <p className="text-[10px] text-[#9B9CAA] leading-tight">
                * Daily XP from battles is capped at 200 XP to prevent repetitive farming.
              </p>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

