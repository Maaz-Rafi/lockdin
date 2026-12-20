import Link from 'next/link';
import { Sparkles, ArrowRight } from 'lucide-react';
import { Lockie } from '@/components/guide/Lockie';

export function GuideTeaser() {
  return (
    <section
      aria-label="Guide Mode sample preview"
      className="mx-auto max-w-5xl px-4 py-10"
    >
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4 min-w-0">
          <Lockie state="greeting" size={110} />
          <div className="space-y-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-2)]">
              <Sparkles size={12} /> Interactive sample preview
            </span>
            <h2 className="text-xl font-bold text-[var(--text)]">
              Meet Lockie — your personal TAPMI study guide
            </h2>
            <p className="text-sm text-[var(--text-2)] max-w-xl">
              Get a deterministic exam roadmap, slide-by-slide explanations, and Teach-Back checks grounded strictly in your course notes.
            </p>
          </div>
        </div>
        <div className="shrink-0">
          <Link
            href="/login"
            className="motion-press inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <span>Sign in to try Guide Mode</span>
            <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </section>
  );
}
