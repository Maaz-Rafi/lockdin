import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { BrandMark } from '@/components/layout/BrandMark';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { breadcrumbSchema, SITE_URL } from '@/lib/seo';

export const metadata: Metadata = {
  title: 'Privacy Policy | LOCKD.IN',
  description: 'How LOCKD.IN protects student accounts, private notes, uploaded study materials, and AI interactions.',
  alternates: { canonical: '/privacy' },
  robots: { index: true, follow: true },
  openGraph: {
    type: 'website',
    url: `${SITE_URL}/privacy`,
    siteName: 'LOCKD.IN',
    title: 'Privacy Policy | LOCKD.IN',
    description: 'How LOCKD.IN protects student accounts, private notes, uploaded study materials, and AI interactions.',
  },
  twitter: {
    card: 'summary',
    title: 'Privacy Policy | LOCKD.IN',
    description: 'How LOCKD.IN protects student accounts, private notes, uploaded study materials, and AI interactions.',
  },
};

const privacyBreadcrumbs = breadcrumbSchema([
  { name: 'Home', path: '/' },
  { name: 'Privacy Policy', path: '/privacy' },
]);

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#111218] text-[#F1F2F4]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(privacyBreadcrumbs) }}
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
              href="/terms"
              className="inline-flex items-center rounded-lg border border-[#2A2C35] bg-[#111218] px-3 py-1.5 text-xs font-medium text-[#D1D2DA] hover:border-[#B6F36A] hover:text-[#F1F2F4] transition-colors"
            >
              Terms
            </Link>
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
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[#4ADE80]/30 bg-[#4ADE80]/10 px-2.5 py-1 text-xs font-semibold text-[#4ADE80]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Student Privacy &amp; Data Protection</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
          <p className="text-sm text-[#9B9CAA]">
            Last updated: December 2, 2026 · Applies to LOCKD.IN (<span className="text-[#F1F2F4]">tapmi-lockd.in</span>)
          </p>
        </div>

        <section className="rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-6 space-y-3 text-sm text-[#D1D2DA] leading-relaxed">
          <h2 className="text-base font-bold text-[#F1F2F4]">1. Information We Collect</h2>
          <p>
            When you sign in with Google, LOCKD.IN stores your verified email address, display name, and profile avatar URL solely to authenticate your campus account, personalize your workspace, and verify access approvals.
          </p>
          <p>
            Inside the platform, we also store your optional public nickname, semester selection, quiz/battle scores, XP progress, study tasks, saved AI conversations, and any private notes or PDFs you choose to upload.
          </p>
        </section>

        <section className="rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-6 space-y-3 text-sm text-[#D1D2DA] leading-relaxed">
          <h2 className="text-base font-bold text-[#F1F2F4]">2. Encryption, Isolation &amp; Storage Security</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>All traffic is encrypted in transit using HTTPS/TLS with HTTP Strict Transport Security (HSTS) and enforced Content Security Policy (CSP).</li>
            <li>Student databases use PostgreSQL Row-Level Security (RLS) so each student can access only their own profile, progress, chats, and private uploads.</li>
            <li>All uploaded study documents, PDFs, and slide previews live in private, non-public storage buckets streamed exclusively through authenticated endpoints.</li>
            <li>Course notes and slides marked protected display a dynamic student email watermark to prevent unauthorized redistribution.</li>
          </ul>
        </section>

        <section className="rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-6 space-y-3 text-sm text-[#D1D2DA] leading-relaxed">
          <h2 className="text-base font-bold text-[#F1F2F4]">3. AI Study Companion &amp; Model Processing</h2>
          <p>
            When you submit questions in AI Study Companion, Quiz Arena, or Rescue Kit, only your prompt and relevant selected source excerpts are transmitted securely over TLS to our configured AI providers (Google Gemini and OpenAI) to generate your answer. Private notes and uploads are never visible to other students.
          </p>
        </section>

        <section className="rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-6 space-y-3 text-sm text-[#D1D2DA] leading-relaxed">
          <h2 className="text-base font-bold text-[#F1F2F4]">4. Your Privacy Controls &amp; Deletion Rights</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Leaderboard visibility:</strong> You can hide or show your profile on the public leaderboard at any time in{' '}
              <Link href="/settings" className="text-[#B6F36A] hover:underline">Account Settings</Link>.
            </li>
            <li>
              <strong>Personal sources:</strong> You can rename or permanently delete your private notes and uploaded documents directly in AI Study Companion.
            </li>
            <li>
              <strong>Account removal:</strong> To request full account deletion, submit a request through{' '}
              <Link href="/feedback" className="text-[#B6F36A] hover:underline">Student Feedback</Link> while signed in.
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
