'use client';

import React, { useState } from 'react';
import {
  Medal,
  Trophy,
  Swords,
  Flame,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';

export default function LeaderboardPage() {
  const [activeBoard, setActiveBoard] = useState<'arena' | 'contribution'>('arena');
  const [timeframe, setTimeframe] = useState<'weekly' | 'monthly'>('weekly');

  const arenaLeaderboard = [
    { rank: 1, name: 'Karan_BBA26', wins: 14, winRate: '88%', xp: 1250, badge: 'Grandmaster' },
    { rank: 2, name: 'Pooja_MathWhiz', wins: 11, winRate: '79%', xp: 980, badge: 'Duelist' },
    { rank: 3, name: 'Siddharth_R', wins: 9, winRate: '75%', xp: 890, badge: 'Warrior' },
    { rank: 4, name: 'Aditya (You)', wins: 6, winRate: '75%', xp: 850, badge: 'Lock-In Scholar', isYou: true },
    { rank: 5, name: 'Rohan_V', wins: 5, winRate: '62%', xp: 720, badge: 'Apprentice' },
  ];

  const contributionLeaderboard = [
    { rank: 1, name: 'Sneha_Topper', answersAccepted: 12, notesShared: 4, points: 640 },
    { rank: 2, name: 'Aarav_Sharma', answersAccepted: 9, notesShared: 3, points: 510 },
    { rank: 3, name: 'Aditya (You)', answersAccepted: 4, notesShared: 2, points: 260, isYou: true },
    { rank: 4, name: 'Nikhil_K', answersAccepted: 3, notesShared: 1, points: 190 },
  ];

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-[#B6F36A] uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Medal className="w-3.5 h-3.5" />
              <span>Academic Recognition</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
              Leaderboards
            </h1>
            <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1">
              Celebrate verified peer contributions and battle arena performance.
            </p>
          </div>

          {/* Timeframe pill */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#1D1F26] border border-[#2A2C35] self-start sm:self-auto">
            <button
              onClick={() => setTimeframe('weekly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                timeframe === 'weekly'
                  ? 'bg-[#B6F36A] text-black shadow-sm'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              This Week
            </button>
            <button
              onClick={() => setTimeframe('monthly')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                timeframe === 'monthly'
                  ? 'bg-[#B6F36A] text-black shadow-sm'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
              }`}
            >
              All Semester
            </button>
          </div>
        </div>

        {/* Privacy & Anti-Cheating Safeguard Notice */}
        <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] text-xs text-[#9B9CAA] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#B6F36A]" />
            <span>Strict Student Privacy: Students are ranked solely on opt-in public nicknames and verified syllabus achievements. Real grades and private study hours are never published.</span>
          </div>
        </div>

        {/* Dual Leaderboard Tabs */}
        <div className="flex items-center gap-2 border-b border-[#2A2C35] pb-2 text-xs font-semibold">
          <button
            onClick={() => setActiveBoard('arena')}
            className={`px-4 py-2 rounded-xl flex items-center gap-2 transition-all ${
              activeBoard === 'arena'
                ? 'bg-[#1D1F26] text-[#B6F36A] border border-[#2A2C35]'
                : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
            }`}
          >
            <Swords className="w-4 h-4 text-[#B6F36A]" />
            <span>Battle Arena & Quizzes</span>
          </button>
          <button
            onClick={() => setActiveBoard('contribution')}
            className={`px-4 py-2 rounded-xl flex items-center gap-2 transition-all ${
              activeBoard === 'contribution'
                ? 'bg-[#1D1F26] text-[#A78BFA] border border-[#2A2C35]'
                : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
            }`}
          >
            <Sparkles className="w-4 h-4 text-[#A78BFA]" />
            <span>Community Contributions</span>
          </button>
        </div>

        {/* Leaderboard Table Card */}
        <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] shadow-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#2A2C35] text-[10px] text-[#9B9CAA] uppercase tracking-wider">
                  <th className="pb-3 px-3">Rank</th>
                  <th className="pb-3 px-3">Student Nickname</th>
                  {activeBoard === 'arena' ? (
                    <>
                      <th className="pb-3 px-3">1v1 Wins</th>
                      <th className="pb-3 px-3">Win Rate</th>
                      <th className="pb-3 px-3 text-right">Earned XP</th>
                    </>
                  ) : (
                    <>
                      <th className="pb-3 px-3">Accepted Solutions</th>
                      <th className="pb-3 px-3">Verified Notes</th>
                      <th className="pb-3 px-3 text-right">Contribution Points</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A2C35]/60">
                {activeBoard === 'arena'
                  ? arenaLeaderboard.map((item) => (
                      <tr
                        key={item.rank}
                        className={`hover:bg-[#111218]/50 transition-colors ${
                          item.isYou ? 'bg-[#B6F36A]/5 font-bold' : ''
                        }`}
                      >
                        <td className="py-3 px-3">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs ${
                              item.rank === 1
                                ? 'bg-[#FBBF24] text-black'
                                : item.rank === 2
                                ? 'bg-[#9B9CAA] text-black'
                                : item.rank === 3
                                ? 'bg-[#FF826C] text-black'
                                : 'text-[#9B9CAA]'
                            }`}
                          >
                            {item.rank}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#F1F2F4]">
                            {item.name}
                            {item.isYou && (
                              <span className="ml-2 text-[10px] px-1.5 py-0.2 rounded bg-[#B6F36A]/20 text-[#B6F36A]">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#9B9CAA]">{item.badge}</div>
                        </td>
                        <td className="py-3 px-3 text-[#F1F2F4]">{item.wins}</td>
                        <td className="py-3 px-3 text-[#4ADE80]">{item.winRate}</td>
                        <td className="py-3 px-3 text-right font-black text-[#B6F36A]">
                          {item.xp} XP
                        </td>
                      </tr>
                    ))
                  : contributionLeaderboard.map((item) => (
                      <tr
                        key={item.rank}
                        className={`hover:bg-[#111218]/50 transition-colors ${
                          item.isYou ? 'bg-[#A78BFA]/5 font-bold' : ''
                        }`}
                      >
                        <td className="py-3 px-3">
                          <span className="font-bold text-xs text-[#9B9CAA]">#{item.rank}</span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-[#F1F2F4]">
                            {item.name}
                            {item.isYou && (
                              <span className="ml-2 text-[10px] px-1.5 py-0.2 rounded bg-[#A78BFA]/20 text-[#A78BFA]">
                                YOU
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-[#F1F2F4]">{item.answersAccepted}</td>
                        <td className="py-3 px-3 text-[#F1F2F4]">{item.notesShared}</td>
                        <td className="py-3 px-3 text-right font-black text-[#A78BFA]">
                          {item.points} Pts
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

