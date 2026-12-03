import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';
import { BrandMark } from '@/components/layout/BrandMark';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { breadcrumbSchema, SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Terms & Conditions | LOCKD.IN',
  description:
    'Terms and conditions governing student access, course materials, AI tools, community conduct, and memberships on LOCKD.IN.',
  alternates: { canonical: '/terms' },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/terms`,
    siteName: 'LOCKD.IN',
    title: 'Terms & Conditions | LOCKD.IN',
    description:
      'Terms and conditions governing student access, course materials, AI tools, community conduct, and memberships on LOCKD.IN.',
  },
  twitter: {
    card: 'summary',
    title: 'Terms & Conditions | LOCKD.IN',
    description:
      'Terms and conditions governing student access, course materials, AI tools, community conduct, and memberships on LOCKD.IN.',
  },
};

const termsBreadcrumbs = breadcrumbSchema([
  { name: 'Home', path: '/' },
  { name: 'Terms & Conditions', path: '/terms' },
]);

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[#111218] text-[#F1F2F4]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(termsBreadcrumbs) }}
      />
      <header className="border-b border-[#2A2C35] bg-[#1D1F26]/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="font-extrabold tracking-tight text-[#F1F2F4]">LOCKD.IN</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2C35] bg-[#111218] px-3 py-1.5 text-xs font-medium text-[#D1D2DA] hover:border-[#B6F36A] hover:text-[#F1F2F4] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to home</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-8">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[#A78BFA]/30 bg-[#A78BFA]/10 px-2.5 py-1 text-xs font-semibold text-[#A78BFA]">
            <FileText className="h-3.5 w-3.5" />
            <span>Platform Rules &amp; Academic Terms</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Terms &amp; Conditions</h1>
          <p className="text-sm text-[#9B9CAA]">
            Effective for LOCKD.IN, an independent academic workspace for TAPMI Bengaluru BBA students.
          </p>
        </div>

        <section className="space-y-3 rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-6">
          <h2 className="text-base font-bold text-[#F1F2F4]">1. Eligibility &amp; Account Access</h2>
          <p className="text-sm leading-relaxed text-[#D1D2DA]">
            Access to student study zones requires verified Google sign-in and administrator approval. Accounts may be
            suspended or restricted for policy violations, unauthorized sharing, or misuse of platform resources.
          </p>
        </section>

        <section className="space-y-3 rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-6">
          <h2 className="text-base font-bold text-[#F1F2F4]">2. Study Materials &amp; Distribution</h2>
          <p className="text-sm leading-relaxed text-[#D1D2DA]">
            Published course materials, professor notes, and revision packs are provided solely for personal academic
            study. View-only materials may not be scraped, redistributed, or re-uploaded outside LOCKD.IN. Downloads are
            permitted only where explicit version-level distribution approval has been recorded.
          </p>
        </section>

        <section className="space-y-3 rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-6">
          <h2 className="text-base font-bold text-[#F1F2F4]">3. AI Study Companion &amp; Eligibility</h2>
          <p className="text-sm leading-relaxed text-[#D1D2DA]">
            AI-powered tools are subject to availability, rate limits, and age/consent eligibility (verified 18+ status
            or verified parent/guardian consent where applicable). AI outputs are study aids and should be cross-checked
            against official course syllabi and faculty guidance.
          </p>
        </section>

        <section className="space-y-3 rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-6">
          <h2 className="text-base font-bold text-[#F1F2F4]">4. Community, Study Rooms &amp; Battle Arena</h2>
          <p className="text-sm leading-relaxed text-[#D1D2DA]">
            Students must maintain respectful academic conduct in Community channels, Study Rooms, Doubt Drop, and Battle
            Arena. Harassment, spam, automated exploitation, or sharing unauthorized exam content will result in muting,
            restriction, or account removal.
          </p>
        </section>

        <section className="space-y-3 rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-6">
          <h2 className="text-base font-bold text-[#F1F2F4]">5. Memberships &amp; Contact</h2>
          <p className="text-sm leading-relaxed text-[#D1D2DA]">
            Promotional or Free Launch access periods are governed by active campaign dates and administrator grants. For
            account, billing, or content takedown requests, contact the platform administrator or review our{' '}
            <Link href="/privacy" className="text-[#B6F36A] hover:underline">
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
