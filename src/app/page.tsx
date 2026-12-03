import { Announcements } from '@/components/updates/Announcements';
import { ExamCountdown } from '@/components/learning/ExamCountdown';
import { BrandMark } from '@/components/layout/BrandMark';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import React from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Swords,
  Archive,
  LifeBuoy,
  Trophy,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import type { Metadata } from 'next';
import { APP_NAME, APP_TAGLINE } from '@/lib/constants';
import { HOMEPAGE_DESCRIPTION, HOMEPAGE_TITLE, SITE_KEYWORDS, SITE_STRUCTURED_DATA, SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: HOMEPAGE_TITLE,
  description: HOMEPAGE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: APP_NAME,
    title: HOMEPAGE_TITLE,
    description: HOMEPAGE_DESCRIPTION,
    images: [{ url: '/lockdin-logo.webp', width: 512, height: 512, alt: APP_NAME }],
  },
  twitter: {
    card: 'summary',
    title: HOMEPAGE_TITLE,
    description: HOMEPAGE_DESCRIPTION,
    images: ['/lockdin-logo.webp'],
  },
};

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#111218] text-[#F1F2F4] flex flex-col selection:bg-[#B6F36A] selection:text-black">
      {SITE_STRUCTURED_DATA.map((schema, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      ))}
      {/* Top Navbar */}
      <header className="border-b border-[#2A2C35] bg-[#111218]/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandMark />
            <div>
              <span className="font-extrabold text-base tracking-tight text-[#F1F2F4]">
                {APP_NAME}
              </span>
              <span className="ml-2 text-[10px] text-[#A78BFA] font-bold px-2 py-0.5 rounded-md bg-[#A78BFA]/10 border border-[#A78BFA]/20">
                TAPMI BBA &apos;26
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="text-xs font-semibold text-[#9B9CAA] hover:text-[#F1F2F4] px-3 py-1.5 transition-colors"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-lg bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black text-xs font-bold transition-all active:scale-[0.98] flex items-center gap-1.5"
            >
              <span>Enter Study Zone</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col">
        {/* Asymmetric 60/40 Editorial Hero */}
        <section className="pt-12 pb-16 md:pt-16 md:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-xs font-medium text-[#B6F36A]">
                <span>TAPMI Bengaluru BBA Study Workspace</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-[-0.03em] text-[#F1F2F4] leading-[1.08]">
                Your semester. <br />
                Your study zone. <br />
                <span className="text-[#B6F36A]">Lock in.</span>
              </h1>

              <p className="text-base sm:text-lg text-[#9B9CAA] max-w-xl leading-relaxed">
                A focused academic workspace for BBA students at TAPMI Bengaluru.
                Find published course materials, keep your study notes organized by unit, and prepare around your exam schedule.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/dashboard"
                  className="px-6 py-3 rounded-lg bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black text-sm font-bold transition-all active:scale-[0.98] flex items-center gap-2 group"
                >
                  <span>Launch Dashboard</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </Link>
                <Link
                  href="/login"
                  className="px-5 py-3 rounded-lg border border-[#2A2C35] bg-[#1D1F26] hover:border-[#B6F36A]/50 text-[#F1F2F4] text-sm font-semibold transition-all active:scale-[0.98]"
                >
                  Sign In with Google
                </Link>
              </div>

              <div className="pt-6 border-t border-[#2A2C35]/60 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#9B9CAA]">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#B6F36A]" />
                  <span>Course materials organized by subject</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#B6F36A]" />
                  <span>Verified student access required</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#B6F36A]" />
                  <span>Private study areas protected per account</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#B6F36A]" />
                  <span>Free Launch access active for approved students</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 grid gap-3">
              <ExamCountdown variant="banner" />
              <Announcements publicHome />
            </div>
          </div>
        </section>

      {/* Bento Grid Feature Preview */}
      <section className="py-12 pb-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
        <div className="mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#F1F2F4] tracking-[-0.02em]">
            Built for semester prep.
          </h2>
          <p className="text-sm text-[#9B9CAA] mt-2">
            Published course materials, collaborative study rooms, quizzes, and exam prep in one place.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-6">
          {/* Card 1: Battle Arena */}
          <div className="md:col-span-2 p-6 sm:p-8 rounded-2xl bg-[#1D1F26] border border-[#2A2C35] hover:border-[#B6F36A]/50 transition-colors flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#B6F36A]/10 border border-[#B6F36A]/20 text-[11px] font-bold text-[#B6F36A] mb-4 uppercase">
                <Swords className="w-3.5 h-3.5" />
                Live 1v1 &amp; Quiz Arena
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-[#F1F2F4] mb-2">
                Battle Arena
              </h3>
              <p className="text-sm text-[#9B9CAA] max-w-lg mb-6">
                Challenge peers in real-time 1v1 subject duels, climb the verified XP leaderboard, and drill reviewed semester question banks.
              </p>
            </div>
            <Link
              href="/arena"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B6F36A] hover:text-[#B6F36A]/80 transition-colors"
            >
              <span>Enter Battle Arena</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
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
                Search published course materials and build study packs; live AI answers and generation are unlocked for admin-verified 18+ student accounts.
              </p>
            </div>
            <Link
              href="/study-companion"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B6F36A] hover:text-[#B6F36A]/80 transition-colors"
            >
              <span>Open Companion</span>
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
                High-yield checklists, past exam papers, and timed revision runs tailored to your upcoming BBA semester exams.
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
                Practical exam strategies, study habits, and preparation tips for BBA students.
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
            <BrandMark size={28} />
            <span className="font-bold text-[#F1F2F4]">{APP_NAME}</span>
            <span>·</span>
            <span>{APP_TAGLINE}</span>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <Link href="/privacy" className="text-[#B6F36A] hover:underline">
              Privacy Policy
            </Link>
            <span>·</span>
            <Link href="/terms" className="text-[#B6F36A] hover:underline">
              Terms &amp; Conditions
            </Link>
            <span>·</span>
            <span>Exclusively for TAPMI Bengaluru BBA</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
