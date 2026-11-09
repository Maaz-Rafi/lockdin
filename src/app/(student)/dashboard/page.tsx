'use client';

import React from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Swords,
  BookOpen,
  Archive,
  LifeBuoy,
  Trophy,
  ArrowRight,
  Clock,
  Flame,
  CheckCircle2,
  Calendar,
  AlertCircle,
  FileText,
  Bookmark,
  Zap,
} from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';
import { PageShell } from '@/components/layout/PageShell';
import { usePracticeXp } from '@/lib/use-practice-xp';
import {
  DEMO_SUBJECTS,
  DEMO_ANNOUNCEMENTS,
  DEMO_RESCUE_KIT,
} from '@/lib/demo-data';

export default function DashboardPage() {
  const totalXp = usePracticeXp();
  const { profile } = useStudent();
  const subjects = DEMO_SUBJECTS;
  const announcements = DEMO_ANNOUNCEMENTS;
  const daysToExam = 24; // Admin-managed examination countdown

  return (
    <PageShell>
      <div className="space-y-6">
        {/* Hero Banner with Personalized Greeting */}
        <div className="relative rounded-2xl bg-gradient-to-r from-[#1D1F26] via-[#1D1F26] to-[#252832] border border-[#2A2C35] p-6 sm:p-8 overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#B6F36A]/5 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#B6F36A]/10 border border-[#B6F36A]/20 text-[11px] font-bold text-[#B6F36A] mb-3">
                <Flame className="w-3.5 h-3.5 text-[#FF826C] animate-pulse" />
                <span>Semester Survival Mode • BBA Sem 1</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
                Hey {profile.nickname || profile.full_name}, time to lock in.
              </h1>
              <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1 max-w-xl">
                Your academic comeback starts here. You have completed 3 of 15 syllabus milestones this week.
              </p>
            </div>

            {/* Exam Countdown Widget */}
            <div className="flex items-center gap-4 p-4 rounded-xl bg-[#111218]/90 border border-[#2A2C35] shrink-0">
              <div className="w-12 h-12 rounded-xl bg-[#FF826C]/10 border border-[#FF826C]/30 flex flex-col items-center justify-center text-[#FF826C]">
                <Clock className="w-5 h-5 mb-0.5" />
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold tracking-wider text-[#9B9CAA]">
                  Next Examination
                </div>
                <div className="text-lg font-black text-[#F1F2F4] leading-tight">
                  {daysToExam} Days Left
                </div>
                <div className="text-[11px] text-[#FF826C] font-semibold">
                  Financial Accounting Mid-Term
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Announcements Bar */}
        {announcements.length > 0 && (
          <div className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] flex items-start gap-3">
            <div className="p-1.5 rounded-lg bg-[#A78BFA]/20 text-[#A78BFA] shrink-0 mt-0.5">
              <AlertCircle className="w-4 h-4" />
            </div>
            <div className="flex-1 text-xs">
              <span className="font-bold text-[#F1F2F4] mr-2">Notice:</span>
              <span className="text-[#9B9CAA]">{announcements[0].content}</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded bg-[#A78BFA]/15 text-[#A78BFA] font-bold shrink-0">
              OFFICIAL
            </span>
          </div>
        )}

        {/* Quick Launchpad Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Quick Battle */}
          <Link
            href="/arena"
            className="p-5 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A] transition-all group relative overflow-hidden"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-lg bg-[#B6F36A]/10 border border-[#B6F36A]/20 flex items-center justify-center text-[#B6F36A] group-hover:scale-105 transition-transform">
                <Swords className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#B6F36A]/20 text-[#B6F36A]">
                LIVE 1v1
              </span>
            </div>
            <div className="font-bold text-sm text-[#F1F2F4] group-hover:text-[#B6F36A] transition-colors">
              Battle Arena
            </div>
            <div className="text-[11px] text-[#9B9CAA] mt-1">
              Challenge classmates to 10-Q accounting duels.
            </div>
          </Link>

          {/* Quick Quiz */}
          <Link
            href="/quiz"
            className="p-5 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#A78BFA] transition-all group"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-lg bg-[#A78BFA]/10 border border-[#A78BFA]/20 flex items-center justify-center text-[#A78BFA] group-hover:scale-105 transition-transform">
                <Sparkles className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#A78BFA]/20 text-[#A78BFA]">
                SOLO
              </span>
            </div>
            <div className="font-bold text-sm text-[#F1F2F4] group-hover:text-[#A78BFA] transition-colors">
              Solo Quiz Arena
            </div>
            <div className="text-[11px] text-[#9B9CAA] mt-1">
              Practice 5, 10, or 15 questions by topic.
            </div>
          </Link>

          {/* The Notes Vault */}
          <Link
            href="/vault"
            className="p-5 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#FF826C] transition-all group"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-lg bg-[#FF826C]/10 border border-[#FF826C]/20 flex items-center justify-center text-[#FF826C] group-hover:scale-105 transition-transform">
                <Archive className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#FF826C]/20 text-[#FF826C]">
                VAULT
              </span>
            </div>
            <div className="font-bold text-sm text-[#F1F2F4] group-hover:text-[#FF826C] transition-colors">
              The Notes Vault
            </div>
            <div className="text-[11px] text-[#9B9CAA] mt-1">
              Professor PPTs, formula sheets, past papers.
            </div>
          </Link>

          {/* Rescue Kit */}
          <Link
            href="/rescue-kit"
            className="p-5 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#4ADE80] transition-all group"
          >
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-lg bg-[#4ADE80]/10 border border-[#4ADE80]/20 flex items-center justify-center text-[#4ADE80] group-hover:scale-105 transition-transform">
                <LifeBuoy className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#4ADE80]/20 text-[#4ADE80]">
                URGENT
              </span>
            </div>
            <div className="font-bold text-sm text-[#F1F2F4] group-hover:text-[#4ADE80] transition-colors">
              Last-Night Rescue Kit
            </div>
            <div className="text-[11px] text-[#9B9CAA] mt-1">
              Cheat sheets, definitions, and high-yield traps.
            </div>
          </Link>
        </div>

        {/* Main Content 2-Column Bento */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Subject Progress Overview */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#F1F2F4]">Subject Command Center</h2>
                <p className="text-xs text-[#9B9CAA]">Semester 1 Curriculum Progress</p>
              </div>
              <Link
                href="/subjects"
                className="text-xs font-semibold text-[#B6F36A] hover:underline flex items-center gap-1"
              >
                <span>View All 5 Subjects</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-3">
              {subjects.map((subj) => (
                <Link
                  key={subj.id}
                  href={`/subjects/${subj.slug}`}
                  className="p-4 rounded-xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#3A3C45] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-lg bg-[#111218] border border-[#2A2C35] flex items-center justify-center font-bold text-xs text-[#B6F36A] group-hover:border-[#B6F36A] transition-colors">
                      {subj.code.replace('BBA', '')}
                    </div>
                    <div>
                      <div className="font-bold text-sm text-[#F1F2F4] group-hover:text-[#B6F36A] transition-colors">
                        {subj.name}
                      </div>
                      <div className="text-[11px] text-[#9B9CAA] flex items-center gap-2">
                        <span>{subj.code}</span>
                        <span>•</span>
                        <span>{subj.units?.length || 2} Units</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:w-48 shrink-0">
                    <div className="flex-1">
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-[#9B9CAA]">Progress</span>
                        <span className="font-semibold text-[#F1F2F4]">
                          {subj.slug === 'accounting' ? '65%' : '20%'}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#111218] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#B6F36A] rounded-full"
                          style={{ width: subj.slug === 'accounting' ? '65%' : '20%' }}
                        />
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#9B9CAA] group-hover:text-[#F1F2F4] group-hover:translate-x-1 transition-all" />
                  </div>
                </Link>
              ))}
            </div>

            {/* Resume Studying Shortcut */}
            <div className="p-4 rounded-xl bg-gradient-to-r from-[#1D1F26] to-[#111218] border border-[#B6F36A]/30 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#B6F36A] text-black flex items-center justify-center font-bold">
                  ▶
                </div>
                <div>
                  <div className="text-xs font-bold text-[#F1F2F4]">Resume: Journal Entries</div>
                  <div className="text-[11px] text-[#9B9CAA]">Unit 1 • Financial Accounting</div>
                </div>
              </div>
              <Link
                href="/subjects/accounting"
                className="px-3 py-1.5 rounded-lg bg-[#B6F36A] text-black text-xs font-bold hover:bg-[#B6F36A]/90 transition-colors"
              >
                Continue
              </Link>
            </div>
          </div>

          {/* Right Col: Rescue Kit Card & Gamification Stats */}
          <div className="space-y-4">
            {/* Featured Rescue Kit Widget */}
            <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#FF826C] uppercase tracking-wider flex items-center gap-1.5">
                  <LifeBuoy className="w-3.5 h-3.5" />
                  Featured Rescue Pack
                </span>
                <span className="text-[10px] text-[#9B9CAA]">Sem 1</span>
              </div>
              <h3 className="font-bold text-sm text-[#F1F2F4]">{DEMO_RESCUE_KIT.title}</h3>
              <p className="text-[11px] text-[#9B9CAA] leading-relaxed">
                {DEMO_RESCUE_KIT.description}
              </p>

              <div className="space-y-1.5 pt-2">
                {DEMO_RESCUE_KIT.items?.slice(0, 2).map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-lg bg-[#111218] border border-[#2A2C35] text-[11px] flex items-center justify-between"
                  >
                    <span className="text-[#F1F2F4] truncate">{item.title}</span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#2A2C35] text-[#9B9CAA] uppercase font-bold shrink-0">
                      {item.item_type}
                    </span>
                  </div>
                ))}
              </div>

              <Link
                href="/rescue-kit"
                className="w-full mt-2 py-2 rounded-lg bg-[#FF826C]/10 border border-[#FF826C]/30 hover:bg-[#FF826C]/20 text-[#FF826C] text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <span>Open Full Rescue Kit</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {/* Weekly Achievements & Badges */}
            <div className="p-5 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#F1F2F4] flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-[#FBBF24]" />
                  Weekly Gamification
                </span>
                <span data-testid="dashboard-total-xp" className="text-xs font-bold text-[#B6F36A]">{totalXp} XP</span>
              </div>

              <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#B6F36A]/10 border border-[#B6F36A]/20 flex items-center justify-center text-[#B6F36A]">
                  <Flame className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#F1F2F4]">3-Day Study Streak</div>
                  <div className="text-[10px] text-[#9B9CAA]">Keep locking in daily for 50 bonus XP</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#A78BFA]/10 border border-[#A78BFA]/20 flex items-center justify-center text-[#A78BFA]">
                  <Swords className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#F1F2F4]">Gladiator Rank #4</div>
                  <div className="text-[10px] text-[#9B9CAA]">6 wins in Accounting 1v1 Arena</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

