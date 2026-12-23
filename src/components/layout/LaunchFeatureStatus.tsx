import Link from 'next/link';
import { ArrowRight, Clock3 } from 'lucide-react';
import { PageShell } from './PageShell';

export function LaunchFeatureStatus({
  title,
  message,
  links = [{ href: '/dashboard', label: 'Back to dashboard' }],
}: {
  title: string;
  message: string;
  links?: Array<{ href: string; label: string }>;
}) {
  return (
    <PageShell>
      <section className="mx-auto max-w-2xl rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8">
        <div className="mb-5 grid size-11 place-items-center rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--amber-soft-text)]">
          <Clock3 className="size-5" aria-hidden="true" />
        </div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]" role="status">
          Launch validation in progress
        </p>
        <h1 className="text-2xl font-extrabold text-[var(--text)]">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-2)]">{message}</p>
        <nav aria-label="Available study areas" className="mt-6 flex flex-wrap gap-3">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition-colors hover:border-[var(--accent)]"
            >
              {link.label}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          ))}
        </nav>
      </section>
    </PageShell>
  );
}
