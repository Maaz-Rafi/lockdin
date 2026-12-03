'use client';

import { studentDisplayName } from '@/lib/auth/display-name';
import { useMemo } from 'react';
import { Announcements } from '@/components/updates/Announcements';
import { DashboardIntroduction } from '@/components/experience/StudentIntroduction';
import { Tasks } from '@/components/updates/Tasks';
import { ExamCountdown } from '@/components/learning/ExamCountdown';
import { useDashboardCatalog } from '@/components/learning/use-learning';
import Link from 'next/link';
import {
  Sparkles,
  Swords,
  Archive,
  LifeBuoy,
  Trophy,
  ArrowRight,
  Flame,
} from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';
import { PageShell } from '@/components/layout/PageShell';

export default function DashboardPage() {
  const { profile, xp } = useStudent();
  const { data: learning } = useDashboardCatalog();
  const subjects = learning?.subjects || [];
  const subjectStats = useMemo(() => {
    const stats = new Map<string, { chapters: number; topics: number; completed: number }>();
    if (!learning) return stats;
    const subjectByChapter = new Map<string, string>();
    const completed = new Set(learning.progress);
    for (const subject of learning.subjects) stats.set(subject.id, { chapters: 0, topics: 0, completed: 0 });
    for (const chapter of learning.chapters) {
      subjectByChapter.set(chapter.id, chapter.subject_id);
      const entry = stats.get(chapter.subject_id);
      if (entry) entry.chapters += 1;
    }
    for (const topic of learning.topics) {
      const entry = stats.get(subjectByChapter.get(topic.unit_id) ?? '');
      if (!entry) continue;
      entry.topics += 1;
      if (completed.has(topic.id)) entry.completed += 1;
    }
    return stats;
  }, [learning]);

  return (
    <PageShell>
      <DashboardIntroduction />
      <div className="space-y-6">
        {/* Hero Banner with Personalized Greeting */}
        <div className="relative rounded-2xl bg-gradient-to-r from-[#1D1F26] via-[#1D1F26] to-[#252832] border border-[#2A2C35] p-6 sm:p-8 overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#B6F36A]/5 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#B6F36A]/10 border border-[#B6F36A]/20 text-[11px] font-bold text-[#B6F36A] mb-3">
                <Flame className="w-3.5 h-3.5 text-[#FF826C] animate-pulse" />
                <span>BBA • Semester {profile.semester}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
                Hey {studentDisplayName(profile)}, time to lock in.
              </h1>
              <p className="text-xs sm:text-sm text-[#9B9CAA] mt-1 max-w-xl">
                Browse your subjects, review course material, and plan your study tasks.
              </p>
            </div>

            <ExamCountdown />
          </div>
        </div>

        <Announcements/>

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
              Challenge classmates in reviewed syllabus battles.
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

        <Tasks subjects={subjects}/>

        {/* Main Content 2-Column Bento */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Subject Progress Overview */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#F1F2F4]">Subject Command Center</h2>
                <p className="text-xs text-[#9B9CAA]">
                  {learning?.semesters?.find((item) => item.is_current)?.name
                    ? `${learning.semesters.find((item) => item.is_current)!.name} Curriculum Progress`
                    : `Semester ${profile.semester} Curriculum Progress`}
                </p>
              </div>
              <Link
                href="/subjects"
                className="text-xs font-semibold text-[#B6F36A] hover:underline flex items-center gap-1"
              >
                <span>View All {subjects.length > 0 ? `${subjects.length} ` : ''}Subjects</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="space-y-3">
              {subjects.map((subj) => {
                const stats = subjectStats.get(subj.id);
                const percent = stats?.topics ? Math.round(100 * stats.completed / stats.topics) : 0;
                return (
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
                        <span>{stats?.chapters ?? 0} Chapters</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 sm:w-48 shrink-0">
                    <div className="flex-1">
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-[#9B9CAA]">Progress</span>
                        <span className="font-semibold text-[#F1F2F4]">
                          {percent}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#111218] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#B6F36A] rounded-full"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#9B9CAA] group-hover:text-[#F1F2F4] group-hover:translate-x-1 transition-all" />
                  </div>
                </Link>
                );
              })}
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
                <span className="text-[10px] text-[#9B9CAA]">Sem {learning?.semesters?.find((item) => item.is_current)?.semester_number ?? profile.semester}</span>
              </div>
              <h3 className="font-bold text-sm text-[#F1F2F4]">Last-Night Rescue Kit</h3>
              <p className="text-xs text-[#9B9CAA]">Subject revision and written mock exams during scheduled exam windows.</p>

              <Link
                href="/rescue-kit"
                className="w-full mt-2 py-2 rounded-lg bg-[#FF826C]/10 border border-[#FF826C]/30 hover:bg-[#FF826C]/20 text-[#FF826C] text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <span>Open Full Rescue Kit</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <Link href="/leaderboard" className="flex items-center justify-between rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-5">
              <span className="flex items-center gap-2 text-xs font-bold text-[#F1F2F4]">
                <Trophy className="w-4 h-4 text-[#FBBF24]" />
                Leaderboard
              </span>
              <span data-testid="dashboard-total-xp" className="text-xs font-bold text-[#B6F36A]">{xp ?? '--'} XP</span>
            </Link>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

