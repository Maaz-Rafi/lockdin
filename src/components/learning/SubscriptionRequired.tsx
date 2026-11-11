import Link from 'next/link';
import { LockKeyhole } from 'lucide-react';
export function SubscriptionRequired({
  message = 'This feature is included with an active LOCKD.IN subscription.',
}: {
  message?: string;
}) {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-[#2A2C35] bg-[#1D1F26] p-6 sm:p-10 text-center space-y-4">
      <LockKeyhole className="mx-auto h-8 w-8 text-[#A78BFA]" />
      <h1 className="text-xl font-semibold">Subscription required</h1>
      <p className="text-sm leading-relaxed text-[#9B9CAA]">{message}</p>
      <p className="text-xs text-[#9B9CAA]">
        Ask the website administrator to grant or renew your access. Online
        checkout is not available yet. Free access and premium subscription access
        are separate.
      </p>
      <Link
        href="/subjects"
        className="inline-block rounded-lg bg-[#B6F36A] px-4 py-2 text-sm font-medium text-black"
      >
        Browse subjects & syllabus
      </Link>
    </div>
  );
}
