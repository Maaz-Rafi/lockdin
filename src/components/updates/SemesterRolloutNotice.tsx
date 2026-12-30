'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles, X } from 'lucide-react';
import { keep, peek, readKept } from '@/lib/client-cache';

type Notice = { rolloutSeq: number; message: string } | null;
const KEY = 'semester-notice';

export function SemesterRolloutNotice() {
  const [notice, setNotice] = useState<Notice>(() => peek<{ notice: Notice }>(KEY)?.notice ?? null);

  useEffect(() => {
    let active = true;
    // This sits on every page. Once a minute is plenty for news that comes twice a year.
    readKept<{ notice: Notice }>(KEY, 60_000, async () => {
      const response = await fetch('/api/student/semester', { cache: 'no-store' });
      if (!response.ok) throw new Error('Semester unavailable.');
      return { notice: (await response.json()).pendingNotice ?? null };
    })
      .then((data) => { if (active) setNotice(data.notice); })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!notice) return null;

  const dismiss = async () => {
    const seq = notice.rolloutSeq;
    setNotice(null);
    keep(KEY, { notice: null });
    try {
      await fetch('/api/student/semester', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rolloutSeq: seq }),
      });
    } catch {
      // Non-blocking
    }
  };

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--accent)]/40 bg-[var(--accent-soft)] px-4 py-2 text-xs text-[#202B36]"
    >
      <div className="flex items-center gap-2 font-medium">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#E88A00]" aria-hidden="true" />
        <span>{notice.message}</span>
      </div>
      <div className="flex items-center gap-3">
        <Link href="/settings" className="font-bold text-[#202B36] underline">
          Profile Settings
        </Link>
        <button
          type="button"
          onClick={() => void dismiss()}
          aria-label="Dismiss semester notice"
          className="rounded-md p-1 hover:bg-black/10"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
