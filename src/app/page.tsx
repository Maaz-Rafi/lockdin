import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import {
  Sparkles,
  Swords,
  Archive,
  LifeBuoy,
  Trophy,
  ArrowRight,
  CheckCircle2,
  ListChecks,
  Medal,
} from 'lucide-react';
import { Announcements } from '@/components/updates/Announcements';
import { ExamCountdown } from '@/components/learning/ExamCountdown';
import { BrandMark } from '@/components/layout/BrandMark';
import { GuideTeaser } from '@/components/guide/GuideTeaser';
import { ScrollReveal, TiltStickerCard } from '@/components/landing/LandingMotion';
import { ThemeToggle } from '@/components/theme/ThemeProvider';
import { readPublicAvatarConfig } from '@/lib/guide/avatar-server';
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
    images: [{ url: '/lockdin-logo.png?v=2', width: 512, height: 512, alt: APP_NAME }],
  },
  twitter: {
    card: 'summary',
    title: HOMEPAGE_TITLE,
    description: HOMEPAGE_DESCRIPTION,
    images: ['/lockdin-logo.png?v=2'],
  },
};

const FEATURES = [
  {
    href: '/arena',
    cta: 'Enter Battle Arena',
    title: 'Battle Arena',
    description:
      'Challenge peers in real-time 1v1 subject duels, climb the verified XP leaderboard, and drill reviewed semester question banks.',
    Icon: Swords,
    previewTitle: '1v1 Subject Duel',
    previewMeta: 'Reviewed question banks · Real-time XP',
  },
  {
    href: '/vault',
    cta: 'Explore Vault',
    title: 'The Notes Vault',
    description:
      'Organized by subject, unit, and exam weightage. Access authorized PPTs, study guides, and past mid-term question papers with signed downloads.',
    Icon: Archive,
    previewTitle: 'Course Materials & Past Papers',
    previewMeta: 'Filter by semester, subject, type & chapter',
  },
  {
    href: '/study-companion',
    cta: 'Open Companion',
    title: 'AI Study Companion',
    description:
      'Search published course materials and build study packs; live AI answers and generation are unlocked for admin-verified 18+ student accounts.',
    Icon: Sparkles,
    previewTitle: 'Source-Grounded Answers',
    previewMeta: 'Cited [S#] notes · Studio study tools',
  },
  {
    href: '/rescue-kit',
    cta: 'Open Rescue Kit',
    title: 'Last-Night Rescue Kit',
    description:
      'High-yield checklists, past exam papers, and timed revision runs tailored to your upcoming BBA semester exams.',
    Icon: LifeBuoy,
    previewTitle: 'Exam-Window Revision',
    previewMeta: 'Short cards · Traps · Checklist',
  },
  {
    href: '/toppers',
    cta: 'Read Insights',
    title: "Topper's Corner",
    description:
      'Practical exam strategies, study habits, and preparation tips for BBA students.',
    Icon: Trophy,
    previewTitle: 'Peer Study Insights',
    previewMeta: 'Curated advice from TAPMI students',
  },
];

export default async function LandingPage() {
  const avatarConfig = await readPublicAvatarConfig();
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
      {SITE_STRUCTURED_DATA.map((schema, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      ))}

      {/* Floating pill navbar */}
      <header className="sticky top-3 z-50 px-3 sm:px-6 lg:px-8 lp-nav-drop">
        <div className="glass-bar mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 sm:gap-3 rounded-full border border-[var(--line)] px-3 sm:px-6 shadow-sm">
          <div className="flex items-center gap-2 shrink-0">
            <BrandMark size={30} />
            <span className="font-display font-extrabold text-sm sm:text-base tracking-tight text-[var(--text)]">
              {APP_NAME}
            </span>
            <span className="hidden md:inline rounded-full bg-[var(--blue-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--blue)]">
              TAPMI BBA &apos;26
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <ThemeToggle compact />
            <Link
              href="/login"
              className="hidden sm:inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-[var(--text-2)] hover:text-[var(--text)] transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/dashboard"
              className="motion-press inline-flex min-h-10 sm:min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
            >
              <span className="sm:hidden">Enter</span>
              <span className="hidden sm:inline">Enter Study Zone</span>
              <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col">
        <div className="mx-auto grid w-full max-w-4xl gap-3 px-4 sm:px-6 pt-8 pb-2">
          <Announcements publicHome />
        </div>

        {/* Hero Section */}
        <section className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-10 pb-20 md:pt-16 md:pb-24 text-center overflow-x-clip">
          <div
            aria-hidden="true"
            className="lp-glow-drift pointer-events-none absolute left-1/2 top-2/3 -translate-x-1/2 -translate-y-1/2 h-80 w-[min(90vw,42rem)] rounded-full bg-[var(--accent-soft)] blur-3xl"
          />

          <div className="relative z-10 mx-auto max-w-5xl space-y-6">
            <p className="lp-hero-rise text-sm font-medium text-[var(--text-2)]" style={{ animationDelay: '0ms' }}>
              No more digging through 400 WhatsApp messages.
            </p>

            <h1 className="lp-hero-rise type-hero text-[var(--text)]" style={{ animationDelay: '70ms' }}>
              Your semester. <span className="text-[var(--blue-deco)]">Your study zone.</span>{' '}
              <span className="mt-2 inline-block -rotate-1 rounded-2xl bg-[var(--accent)] px-3 text-[var(--on-accent)]">Lock in.</span>
            </h1>

            {/* Small pill under heading showing actual next exam if permitted data exists */}
            <div className="lp-hero-rise flex justify-center" style={{ animationDelay: '140ms' }}>
              <ExamCountdown variant="compact" />
            </div>

            <p
              className="lp-hero-rise mx-auto max-w-2xl text-base sm:text-lg text-[var(--text-2)] leading-relaxed"
              style={{ animationDelay: '190ms' }}
            >
              A focused academic workspace for first-year BBA students at TAPMI Bengaluru.
              Find published course materials, keep your study notes together, and plan around your exam schedule.
            </p>

            <div className="lp-hero-rise flex justify-center" style={{ animationDelay: '240ms' }}>
              <Link
                href="/dashboard"
                className="motion-press inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-3 text-base font-bold text-[var(--on-accent)] shadow-sm hover:bg-[var(--accent-hover)] transition-colors"
              >
                <span>Launch Dashboard</span>
                <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>

            {/* Sticker-style product collage: 3 floating & tilting cards */}
            <div className="pt-8 grid grid-cols-1 gap-4 sm:grid-cols-3 max-w-4xl mx-auto text-left">
              <div className="lp-hero-rise" style={{ animationDelay: '300ms' }}>
                <TiltStickerCard restRotateDeg={-2} floatDelayMs={0} className="h-full">
                  <Link
                    href="/arena"
                    className="block h-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-md hover:border-[var(--accent)]/60 hover:shadow-lg transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--accent-text)]">
                      <span>Battle Arena XP</span>
                      <Swords size={16} strokeWidth={1.5} aria-hidden="true" />
                    </div>
                    <p className="mt-2 font-display text-lg font-bold text-[var(--text)]">
                      1v1 Subject Duels
                    </p>
                    <p className="mt-1 text-sm text-[var(--text-2)]">
                      Head-to-head rounds built from reviewed semester question banks.
                    </p>
                  </Link>
                </TiltStickerCard>
              </div>

              <div className="lp-hero-rise" style={{ animationDelay: '380ms' }}>
                <TiltStickerCard restRotateDeg={1} floatDelayMs={650} className="h-full">
                  <Link
                    href="/rescue-kit"
                    className="block h-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-md hover:border-[var(--accent)]/60 hover:shadow-lg transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--accent-text)]">
                      <span>Rescue Kit checklist</span>
                      <ListChecks size={16} strokeWidth={1.5} aria-hidden="true" />
                    </div>
                    <p className="mt-2 font-display text-lg font-bold text-[var(--text)]">
                      Last-Night Revision
                    </p>
                    <p className="mt-1 text-sm text-[var(--text-2)]">
                      Short cards, high-yield traps, and trackable exam checklists.
                    </p>
                  </Link>
                </TiltStickerCard>
              </div>

              <div className="lp-hero-rise" style={{ animationDelay: '460ms' }}>
                <TiltStickerCard restRotateDeg={2} floatDelayMs={1300} className="h-full">
                  <Link
                    href="/leaderboard"
                    className="block h-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-md hover:border-[var(--accent)]/60 hover:shadow-lg transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--accent-text)]">
                      <span>Leaderboard preview</span>
                      <Medal size={16} strokeWidth={1.5} aria-hidden="true" />
                    </div>
                    <p className="mt-2 font-display text-lg font-bold text-[var(--text)]">
                      Cohort XP Standings
                    </p>
                    <p className="mt-1 text-sm text-[var(--text-2)]">
                      Opt-in rankings across quizzes, battles, and chapter progress.
                    </p>
                  </Link>
                </TiltStickerCard>
              </div>
            </div>

            {/* Trust Badges */}
            <ScrollReveal delayMs={60}>
              <div className="mt-12 pt-8 border-t border-[var(--line)] flex flex-wrap items-center justify-center gap-6 sm:gap-10 text-xs text-[var(--text-2)]">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} strokeWidth={1.75} className="text-[var(--success)]" aria-hidden="true" />
                <span>Course materials organized by subject</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} strokeWidth={1.75} className="text-[var(--success)]" aria-hidden="true" />
                <span>Verified Student Access</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} strokeWidth={1.75} className="text-[var(--success)]" aria-hidden="true" />
                <span>Private study areas require approved student access</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} strokeWidth={1.75} className="text-[var(--success)]" aria-hidden="true" />
                <span>Free Launch access active for approved students</span>
              </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* Five features as alternating wide rows */}
        <section className="py-12 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto w-full space-y-10 overflow-x-clip">
          <ScrollReveal>
            <div className="text-center space-y-2">
              <h2 className="type-page-title text-[var(--text)]">Focus. Revise. Dominate.</h2>
              <p className="text-base text-[var(--text-2)]">
                Published course materials, collaborative study rooms, quizzes, and exam prep in one place.
              </p>
            </div>
          </ScrollReveal>

          <div className="space-y-6">
            {FEATURES.map((feature, index) => {
              const Icon = feature.Icon;
              const reversed = index % 2 === 1;
              return (
                <ScrollReveal
                  key={feature.href}
                  direction={reversed ? 'right' : 'left'}
                  delayMs={Math.min(index * 55, 220)}
                >
                  <article className="motion-lift grid grid-cols-1 gap-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 md:grid-cols-12 md:items-center hover:border-[var(--accent)]/50">
                    <div className={`space-y-3 md:col-span-7 ${reversed ? 'md:order-2' : ''}`}>
                      <div className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-text)]">
                        <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                        <span>{feature.title}</span>
                      </div>
                      <h3 className="type-section-title text-[var(--text)]">{feature.title}</h3>
                      <p className="text-base text-[var(--text-2)] leading-relaxed">
                        {feature.description}
                      </p>
                      <div className="pt-1">
                        <Link
                          href={feature.href}
                          className="motion-press inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--accent-text)] hover:underline"
                        >
                          <span>{feature.cta}</span>
                          <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>

                    <div
                      className={`rounded-xl border border-[var(--line)] bg-[var(--surface-3)] p-5 md:col-span-5 ${
                        reversed ? 'md:order-1' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-medium text-[var(--text-3)]">
                        <span>{APP_NAME}</span>
                        <Icon size={16} strokeWidth={1.5} className="text-[var(--blue-deco)]" aria-hidden="true" />
                      </div>
                      <p className="mt-3 font-display text-lg font-bold text-[var(--text)]">
                        {feature.previewTitle}
                      </p>
                      <p className="mt-1 text-sm text-[var(--text-2)]">{feature.previewMeta}</p>
                    </div>
                  </article>
                </ScrollReveal>
              );
            })}
          </div>
        </section>
        {avatarConfig.teaser_enabled && (
          <ScrollReveal delayMs={80}>
            <GuideTeaser />
          </ScrollReveal>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--line)] bg-[var(--surface)] py-8 px-4 text-xs text-[var(--text-2)]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <BrandMark size={28} />
            <span className="font-display font-bold text-[var(--text)]">{APP_NAME}</span>
            <span>—</span>
            <span>{APP_TAGLINE}</span>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <Link href="/privacy" className="font-medium text-[var(--accent-text)] hover:underline">
              Privacy Policy
            </Link>
            <span>·</span>
            <span>Exclusively for TAPMI Bengaluru BBA</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
