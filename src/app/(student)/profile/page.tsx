'use client';

import React from 'react';
import Link from 'next/link';
import {
  User,
  Trophy,
  Swords,
  Brain,
  Bookmark,
  ShieldCheck,
  Zap,
  Flame,
  Settings,
  ArrowRight,
  Download,
  Trash2,
} from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { useStudent } from '@/components/auth/StudentProvider';
import { usePracticeXp } from '@/lib/use-practice-xp';

export default function ProfilePage() {
  const { profile } = useStudent();
  const totalXp = usePracticeXp();

  return (
    <PageShell>
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* Profile Header Banner */}
        <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-[#1D1F26] via-[#1D1F26] to-[#252832] border border-[#2A2C35] flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#B6F36A]/20 border border-[#B6F36A]/40 flex items-center justify-center font-black text-2xl text-[#B6F36A]">
              {profile.nickname ? profile.nickname[0] : 'S'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#F1F2F4]">
                  {profile.full_name || profile.email}
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  Approved Student
                </span>
              </div>
              <div className="text-xs text-[#9B9CAA] mt-0.5">
                Nickname: <span className="text-[#B6F36A] font-semibold">{profile.nickname}</span> • {profile.email}
              </div>
              <div className="text-xs text-[#9B9CAA]">
                Bachelor of Business Administration (BBA) • Semester {profile.semester}
              </div>
            </div>
          </div>

          <Link
            href="/settings"
            className="px-4 py-2 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#F1F2F4] text-xs font-semibold text-[#F1F2F4] transition-colors flex items-center gap-2 self-start sm:self-auto"
          >
            <Settings className="w-4 h-4 text-[#9B9CAA]" />
            <span>Profile Settings</span>
          </Link>
        </div>

        {/* Gamification Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] text-center">
            <Zap className="w-5 h-5 text-[#B6F36A] mx-auto mb-1 fill-[#B6F36A]" />
            <div data-testid="profile-total-xp" className="text-2xl font-black text-[#F1F2F4]">{totalXp}</div>
            <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Total Profile XP</div>
          </div>

          <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] text-center">
            <Swords className="w-5 h-5 text-[#A78BFA] mx-auto mb-1" />
            <div className="text-2xl font-black text-[#F1F2F4]">6 - 2 - 1</div>
            <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">1v1 Battles (W/L/D)</div>
          </div>

          <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] text-center">
            <Brain className="w-5 h-5 text-[#FF826C] mx-auto mb-1" />
            <div className="text-2xl font-black text-[#F1F2F4]">82%</div>
            <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Quiz Accuracy</div>
          </div>

          <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] text-center">
            <Flame className="w-5 h-5 text-[#FBBF24] mx-auto mb-1" />
            <div className="text-2xl font-black text-[#F1F2F4]">3 Days</div>
            <div className="text-[10px] text-[#9B9CAA] uppercase font-bold">Current Streak</div>
          </div>
        </div>

        {/* 2-Column Bento: Unlocked Achievements & Match History */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Unlocked Badges */}
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#F1F2F4] flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#FBBF24]" />
                <span>Earned Badges</span>
              </h2>
              <span className="text-xs text-[#B6F36A] font-bold">3 of 5 Unlocked</span>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-[#111218] border border-[#B6F36A]/30 flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#B6F36A]/10 text-[#B6F36A] flex items-center justify-center font-bold">
                  🔥
                </div>
                <div>
                  <div className="text-xs font-bold text-[#F1F2F4]">First Lock-In</div>
                  <div className="text-[11px] text-[#9B9CAA]">
                    Completed your first solo practice quiz session.
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#111218] border border-[#A78BFA]/30 flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#A78BFA]/10 text-[#A78BFA] flex items-center justify-center font-bold">
                  ⚔️
                </div>
                <div>
                  <div className="text-xs font-bold text-[#F1F2F4]">Arena Gladiator</div>
                  <div className="text-[11px] text-[#9B9CAA]">
                    Won your first 1v1 live battle in Accounting.
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center gap-3 opacity-60">
                <div className="w-10 h-10 rounded-lg bg-[#2A2C35] text-[#9B9CAA] flex items-center justify-center font-bold">
                  🏆
                </div>
                <div>
                  <div className="text-xs font-bold text-[#F1F2F4]">Perfect 10 (Locked)</div>
                  <div className="text-[11px] text-[#9B9CAA]">
                    Score 100% on a 10-question medium battle.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Match History */}
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#F1F2F4] flex items-center gap-2">
                <Swords className="w-4 h-4 text-[#A78BFA]" />
                <span>Recent Battle History</span>
              </h2>
              <span className="text-xs text-[#9B9CAA]">Verified Records</span>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-[#111218] border border-[#4ADE80]/30 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-[#F1F2F4]">vs Rohan V. (Won)</div>
                  <div className="text-[11px] text-[#9B9CAA]">
                    Accounting • Journal Entries • Room TAP101
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-black text-[#4ADE80]">800 - 700</div>
                  <div className="text-[10px] text-[#B6F36A]">+50 XP</div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#111218] border border-[#4ADE80]/30 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-[#F1F2F4]">vs Karan B. (Won)</div>
                  <div className="text-[11px] text-[#9B9CAA]">
                    Accounting • Journal Entries • Room ACC202
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-black text-[#4ADE80]">900 - 600</div>
                  <div className="text-[10px] text-[#B6F36A]">+50 XP</div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#111218] border border-[#F87171]/30 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-[#F1F2F4]">vs Pooja M. (Defeat)</div>
                  <div className="text-[11px] text-[#9B9CAA]">
                    Business Math • Calculus • Room MAT404
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-black text-[#F87171]">500 - 800</div>
                  <div className="text-[10px] text-[#9B9CAA]">+10 XP</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Data Privacy & Export Controls */}
        <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
          <div>
            <div className="font-bold text-[#F1F2F4]">Student Data Portability & Rights</div>
            <div className="text-[#9B9CAA]">
              Download an export of all your quiz responses and earned XP records.
            </div>
          </div>
          <button
            onClick={() => alert('Initiating verified JSON data export of your student profile...')}
            className="px-4 py-2 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] text-xs font-semibold text-[#F1F2F4] hover:text-[#B6F36A] transition-colors flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export My Data</span>
          </button>
        </div>
      </div>
    </PageShell>
  );
}

