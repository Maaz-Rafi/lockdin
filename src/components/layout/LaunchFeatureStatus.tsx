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
      <section className="mx-auto max-w-2xl rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-6 sm:p-8">
        <div className="mb-5 grid size-11 place-items-center rounded-xl border border-[#FBBF24]/25 bg-[#FBBF24]/10 text-[#FBBF24]">
          <Clock3 className="size-5" aria-hidden="true" />
        </div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]" role="status">
          Launch validation in progress
        </p>
        <h1 className="text-2xl font-extrabold text-[#F1F2F4]">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-[#B0B1BE]">{message}</p>
        <nav aria-label="Available study areas" className="mt-6 flex flex-wrap gap-3">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#3A3C45] bg-[#111218] px-4 py-2 text-sm font-semibold text-[#F1F2F4] transition-colors hover:border-[#B6F36A]"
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
