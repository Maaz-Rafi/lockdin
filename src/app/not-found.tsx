import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';
import { BrandMark } from '@/components/layout/BrandMark';
import { APP_NAME } from '@/lib/constants';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-8 text-center shadow-sm space-y-5">
        <div className="mx-auto flex w-fit items-center gap-2.5">
          <BrandMark size={36} />
          <span className="font-display text-lg font-extrabold tracking-tight text-[var(--text)]">
            {APP_NAME}
          </span>
        </div>

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
          <Compass size={24} strokeWidth={1.6} aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-[var(--text)]">Page not found</h1>
          <p className="text-sm text-[var(--text-2)] leading-relaxed">
            That study link moved or doesn&apos;t exist. Head back to your dashboard to keep locking in.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link
            href="/dashboard"
            className="motion-press inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
          <Link
            href="/vault"
            className="motion-press inline-flex min-h-11 items-center rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--text)] hover:border-[var(--accent)] transition-colors"
          >
            Open Vault
          </Link>
        </div>
      </div>
    </div>
  );
}
