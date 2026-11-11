'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useStudent } from '@/components/auth/StudentProvider';
import { learningRequest } from './use-learning';

export function DailyFocus({ hidden }: { hidden: boolean }) {
  const { profile } = useStudent();
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (hidden) return;
    let active: AbortController | undefined;
    const load = () => {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      void learningRequest('/api/student/focus', { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted) { setProgress(data); setError(false); } })
        .catch(() => { if (!controller.signal.aborted) setError(true); });
    };
    const visible = () => { if (!document.hidden) load(); };
    load();
    window.addEventListener('focus', load);
    window.addEventListener('chapter-progress-saved', load);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active?.abort();
      window.removeEventListener('focus', load);
      window.removeEventListener('chapter-progress-saved', load);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [hidden, profile.id, profile.semester]);

  const percent = progress?.total ? Math.round(progress.completed * 100 / progress.total) : 0;
  return <Link href="/subjects" hidden={hidden} className="m-3 rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-3 hover:border-[#B6F36A]">
    <div className="mb-2 flex justify-between text-xs">
      <span className="font-medium text-[#9B9CAA]">Daily Focus</span><span className="text-[#B6F36A]">Semester {profile.semester}</span>
    </div>
    {error ? <p className="text-xs text-[#9B9CAA]">Progress unavailable</p> : progress?.total ? <>
      <progress className="block h-2 w-full accent-[#B6F36A]" aria-label="Semester chapter completion" value={progress.completed} max={progress.total} />
      <p className="mt-2 text-[10px] text-[#D1D2DA]">{progress.completed}/{progress.total} chapters completed · {percent}%</p>
    </> : <p className="text-xs text-[#9B9CAA]">{progress ? 'No published chapters yet' : 'Loading progress…'}</p>}
  </Link>;
}
