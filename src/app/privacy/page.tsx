import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { BrandMark } from '@/components/layout/BrandMark';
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
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(privacyBreadcrumbs) }}
      />
      <header className="border-b border-[var(--line)] bg-[var(--surface)] backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="font-extrabold tracking-tight text-[var(--text)]">LOCKD.IN</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to home</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 space-y-8">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Student Privacy &amp; Data Protection</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
          <p className="text-sm text-[var(--text-2)]">
            Last updated: December 28, 2026 · Applies to LOCKD.IN (<span className="text-[var(--text)]">tapmi-lockd.in</span>)
          </p>
        </div>

        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-3 text-sm text-[var(--text-2)] leading-relaxed">
          <h2 className="text-base font-bold text-[var(--text)]">1. Information We Collect</h2>
          <p>
            LOCKD.IN is for TAPMI Bengaluru students. When you sign up, we store your name and your college email address to check that you are a student, log you in, and personalize your workspace. We send the verification and login emails through Brevo, our email provider, which receives your name and college email for that purpose. A password is optional and is stored only as a one-way hash. If you do not open the verification link, no account is created and the request is deleted.
          </p>
          <p>
            If you used Google sign-in before, we also hold the email address, display name, and profile picture URL that Google shared, until you move your account to your college email. Your progress stays with you.
          </p>
          <p>
            Inside the platform, we also store your optional public nickname, semester selection, quiz/battle scores, XP progress, study tasks, saved AI conversations, and any private notes or PDFs you choose to upload.
          </p>
        </section>

        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-3 text-sm text-[var(--text-2)] leading-relaxed">
          <h2 className="text-base font-bold text-[var(--text)]">2. Encryption, Isolation &amp; Storage Security</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>All traffic is encrypted in transit using HTTPS/TLS with HTTP Strict Transport Security (HSTS) and enforced Content Security Policy (CSP).</li>
            <li>Student databases use PostgreSQL Row-Level Security (RLS) so each student can access only their own profile, progress, chats, and private uploads.</li>
            <li>All uploaded study documents, PDFs, and slide previews live in private, non-public storage buckets streamed exclusively through authenticated endpoints. Clean original files are never exposed directly through student routes.</li>
            <li>
              <strong>Clean previews &amp; brand-only download stamps:</strong> In-app document previews render cleanly without personal watermarks so your reading stays uncluttered. Student downloads carry a compact brand-only <code className="text-[var(--text)]">LOCKD.IN · tapmi-lockd.in</code> stamp and never embed your name, email address, or personal identifiers inside downloaded files.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-3 text-sm text-[var(--text-2)] leading-relaxed">
          <h2 className="text-base font-bold text-[var(--text)]">3B. Administrator Activity Tracking &amp; AI Previews</h2>
          <p>
            To keep AI tools reliable, enforce daily usage limits, prevent abuse, and review aggregate feature adoption, LOCKD.IN maintains a server-written activity log.
          </p>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>What is collected:</strong> User reference, feature name, timestamp, outcome status (completed, failed, blocked limit, or pending), request duration, estimated AI cost in INR, and for AI requests only a sanitized short preview of up to 120 characters with detected email addresses, phone numbers, and secret tokens redacted. Full AI conversations, personal notes, and passwords are never stored in activity logs.
            </li>
            <li>
              <strong>Who can access it:</strong> Only verified LOCKD.IN administrators via authenticated admin APIs protected by PostgreSQL Row-Level Security. Students cannot view other students&apos; activity logs.
            </li>
            <li>
              <strong>Retention:</strong> Activity log entries are recommended for a maximum 180-day operational retention period unless required earlier for security investigation or removed upon verified account deletion.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-3 text-sm text-[var(--text-2)] leading-relaxed">
          <h2 className="text-base font-bold text-[var(--text)]">3. AI Study Companion &amp; Model Processing</h2>
          <p>
            When you submit questions in AI Study Companion, Quiz Arena, or Rescue Kit, only your prompt and relevant selected source excerpts are transmitted securely over TLS to our configured AI providers (Google Gemini and OpenAI) to generate your answer. Private notes and uploads are never visible to other students.
          </p>
          <p>
            Lockie’s voice is made by a computer. It comes from Google Cloud Text-to-Speech, or from <a href="https://github.com/kyutai-labs/pocket-tts" className="text-[var(--accent-text)] hover:underline">Pocket TTS by Kyutai</a> (<a href="https://creativecommons.org/licenses/by/4.0/" className="text-[var(--accent-text)] hover:underline">CC BY 4.0</a>, adjusted).
          </p>
        </section>

        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-3 text-sm text-[var(--text-2)] leading-relaxed">
          <h2 className="text-base font-bold text-[var(--text)]">4. Your Privacy Controls &amp; Deletion Rights</h2>
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong>Leaderboard visibility:</strong> You can hide or show your profile on the public leaderboard at any time in{' '}
              <Link href="/settings" className="text-[var(--accent-text)] hover:underline">Account Settings</Link>.
            </li>
            <li>
              <strong>Personal sources, Memory Lab &amp; Lockie sessions:</strong> You can rename or permanently delete your private notes and uploaded documents in AI Study Companion. Lockie study session transcripts automatically retain for at most 90 days before worker-scheduled deletion, or you can permanently delete any session immediately from <em>Your progress → History</em> inside Guide Mode. Curated Watch It Instead YouTube embeds use privacy-enhanced (<code className="text-[var(--text)]">youtube-nocookie.com</code>) URLs with only curated video titles, channels, and links stored in LOCKD.IN.
            </li>
            <li>
              <strong>Account removal:</strong> To request full account deletion, submit a request through{' '}
              <Link href="/feedback" className="text-[var(--accent-text)] hover:underline">Student Feedback</Link> while signed in.
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
