import { Announcements } from '@/components/updates/Announcements';
import { ExamCountdown } from '@/components/learning/ExamCountdown';
import React from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Swords,
  Archive,
  LifeBuoy,
  Trophy,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Brain,
  Zap,
} from 'lucide-react';
import { APP_NAME, APP_TAGLINE } from '@/lib/constants';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#111218] text-[#F1F2F4] flex flex-col selection:bg-[#B6F36A] selection:text-black">
      {/* Top Navbar */}
      <header className="border-b border-[#2A2C35] bg-[#111218]/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#B6F36A] flex items-center justify-center font-black text-black text-sm tracking-wider">
              L
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-[#F1F2F4]">
                {APP_NAME}
              </span>
              <span className="ml-2 text-[10px] text-[#A78BFA] font-bold px-2 py-0.5 rounded-full bg-[#A78BFA]/10 border border-[#A78BFA]/20">
                TAPMI BBA &apos;26
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-xs font-semibold text-[#9B9CAA] hover:text-[#F1F2F4] px-3 py-1.5 transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-lg bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black text-xs font-bold transition-all shadow-[0_0_15px_rgba(182,243,106,0.3)] flex items-center gap-1.5"
            >
              <span>Enter Study Zone</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        <div className="mx-auto grid w-full max-w-6xl gap-3 px-5 py-4"><ExamCountdown/><Announcements publicHome/></div>
        {/* Hero Section */}
        <section className="relative pt-16 pb-20 md:pt-24 md:pb-32 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto text-center flex-1">
        {/* Subtle background glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-[#B6F36A]/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-1/3 left-1/4 w-72 h-72 bg-[#A78BFA]/5 rounded-full blur-3xl pointer-events-none" />

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#1D1F26] border border-[#2A2C35] text-xs font-medium text-[#B6F36A] mb-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
          <Zap className="w-3.5 h-3.5 fill-[#B6F36A]" />
          <span>No more digging through 400 WhatsApp messages.</span>
        </div>

        <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-[#F1F2F4] max-w-4xl mx-auto leading-[1.1] mb-6">
          Your semester. <br />
          Your study zone. <br />
          <span className="text-[#B6F36A] underline decoration-[#B6F36A]/40 decoration-wavy underline-offset-8">
            Lock in.
          </span>
        </h1>

        <p className="text-base sm:text-lg text-[#9B9CAA] max-w-2xl mx-auto mb-10 leading-relaxed">
          The all-in-one academic companion built exclusively for first-year BBA students at TAPMI Bengaluru.
          Real-time 1v1 battle arena, professor notes vault, last-night rescue kits, and structured Gemini study prompts.
        </p>

        {/* CTA Group */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 max-w-md mx-auto">
          <Link
            href="/dashboard"
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black text-sm font-bold transition-all shadow-[0_0_25px_rgba(182,243,106,0.35)] flex items-center justify-center gap-2 group"
          >
            <span>Launch Dashboard</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
          <Link
            href="/arena"
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#1D1F26] hover:bg-[#252832] border border-[#2A2C35] hover:border-[#A78BFA] text-[#F1F2F4] text-sm font-semibold transition-all flex items-center justify-center gap-2"
          >
            <Swords className="w-4 h-4 text-[#A78BFA]" />
            <span>Try 1v1 Battle Arena</span>
          </Link>
        </div>

        {/* Trust Badges */}
        <div className="mt-14 pt-8 border-t border-[#2A2C35]/60 flex flex-wrap items-center justify-center gap-6 sm:gap-12 text-xs text-[#9B9CAA]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#B6F36A]" />
            <span>5 Core BBA Subjects Seeded</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#B6F36A]" />
            <span>Verified Student Access</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#B6F36A]" />
            <span>Authoritative Live 1v1 Arena</span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#B6F36A]" />
            <span>AI Study Answers with Source Citations</span>
          </div>
        </div>
      </section>

      {/* Bento Grid Feature Preview */}
      <section className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="text-center mb-12">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-tight">
            Focus. Revise. Dominate.
          </h2>
          <p className="text-sm text-[#9B9CAA] mt-2">
            Everything you need for your BBA academic comeback in one unified portal.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
          {/* Card 1: 1v1 Battle Arena */}
          <div className="md:col-span-2 p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A]/50 transition-all flex flex-col justify-between group relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-[#B6F36A]/5 rounded-full blur-2xl group-hover:bg-[#B6F36A]/10 transition-colors pointer-events-none" />
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#B6F36A]/10 border border-[#B6F36A]/20 text-[11px] font-bold text-[#B6F36A] mb-4 uppercase">
                <Swords className="w-3.5 h-3.5" />
                Signature Feature
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-[#F1F2F4] mb-2">
                Battle Arena — Real-Time 1v1 Quiz Duels
              </h3>
              <p className="text-sm text-[#9B9CAA] max-w-lg mb-6">
                Challenge your classmates to private 10-question Accounting sprints. Synchronized 30-second server countdowns, instant answer validation, and authoritative anti-cheat leaderboards.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#111218] border border-[#2A2C35] flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#B6F36A]/20 border border-[#B6F36A]/40 flex items-center justify-center font-bold text-[#B6F36A]">
                  10
                </div>
                <div>
                  <div className="text-xs font-bold text-[#F1F2F4]">Accounting: Journal Entries</div>
                  <div className="text-[11px] text-[#9B9CAA]">Medium • 30s per question • 1,000 Pts</div>
                </div>
              </div>
              <Link
                href="/arena"
                className="px-3 py-1.5 rounded-lg bg-[#B6F36A] text-black text-xs font-bold hover:bg-[#B6F36A]/90 transition-colors"
              >
                Join Duel
              </Link>
            </div>
          </div>

          {/* Card 2: The Notes Vault */}
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#A78BFA]/50 transition-all flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-[#A78BFA]/10 border border-[#A78BFA]/20 flex items-center justify-center text-[#A78BFA] mb-4">
                <Archive className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#F1F2F4] mb-2">The Notes Vault</h3>
              <p className="text-xs text-[#9B9CAA] mb-4 leading-relaxed">
                Organized by subject, unit, and exam weightage. Access authorized PPTs, study guides, and past mid-term question papers with signed downloads.
              </p>
            </div>
            <Link
              href="/vault"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#A78BFA] hover:text-[#A78BFA]/80 transition-colors"
            >
              <span>Explore Vault</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Card 3: AI Study Companion */}
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A]/50 transition-all flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-[#B6F36A]/10 border border-[#B6F36A]/20 flex items-center justify-center text-[#B6F36A] mb-4">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#F1F2F4] mb-2">AI Study Companion</h3>
              <p className="text-xs text-[#9B9CAA] mb-4 leading-relaxed">
                NotebookLM-inspired workspace grounded in your TAPMI course PDFs. Multi-document RAG chat with inline citations and instant Study Studio generation.
              </p>
            </div>
            <Link
              href="/study-companion"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B6F36A] hover:text-[#B6F36A]/80 transition-colors"
            >
              <span>Launch Companion</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Card 4: Last-Night Rescue Kit */}
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#FF826C]/50 transition-all flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-[#FF826C]/10 border border-[#FF826C]/20 flex items-center justify-center text-[#FF826C] mb-4">
                <LifeBuoy className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#F1F2F4] mb-2">Last-Night Rescue Kit</h3>
              <p className="text-xs text-[#9B9CAA] mb-4 leading-relaxed">
                When exams are 12 hours away: Essential definitions, the 5 recurring journal traps, trial balance adjustments, and emergency checklists.
              </p>
            </div>
            <Link
              href="/rescue-kit"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF826C] hover:text-[#FF826C]/80 transition-colors"
            >
              <span>Open Rescue Kit</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Card 5: Topper's Corner */}
          <div className="p-6 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#FBBF24]/50 transition-all flex flex-col justify-between">
            <div>
              <div className="w-10 h-10 rounded-xl bg-[#FBBF24]/10 border border-[#FBBF24]/20 flex items-center justify-center text-[#FBBF24] mb-4">
                <Trophy className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#F1F2F4] mb-2">Topper&apos;s Corner</h3>
              <p className="text-xs text-[#9B9CAA] mb-4 leading-relaxed">
                Real advice from senior BBA batches who scored 9+ CGPA. Practical exam strategies, professor expectations, and common preparation pitfalls.
              </p>
            </div>
            <Link
              href="/toppers"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FBBF24] hover:text-[#FBBF24]/80 transition-colors"
            >
              <span>Read Insights</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#2A2C35] bg-[#111218] py-8 px-4 text-center text-xs text-[#9B9CAA]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#F1F2F4]">{APP_NAME}</span>
            <span>—</span>
            <span>{APP_TAGLINE}</span>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span>Exclusively for TAPMI Bengaluru BBA</span>
            <Link href="/admin" className="text-[#A78BFA] hover:underline font-semibold">
              Admin Portal
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
