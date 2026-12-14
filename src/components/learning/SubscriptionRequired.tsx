import Link from 'next/link';
import { LockKeyhole } from 'lucide-react';
export function SubscriptionRequired({
  message = 'This feature is included with an active LOCKD.IN subscription.',
}: {
  message?: string;
}) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-10 text-center space-y-4">
      <LockKeyhole className="mx-auto h-8 w-8 text-[var(--accent)]" />
      <h1 className="text-xl font-semibold">Subscription required</h1>
      <p className="text-sm leading-relaxed text-[var(--text-2)]">{message}</p>
      <p className="text-xs text-[var(--text-2)]">View prepaid plans or check your current membership.</p>
      <Link
        href="/premium"
        className="inline-block rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--on-accent)]"
      >
        Explore Premium Plans
      </Link>
    </div>
  );
}
