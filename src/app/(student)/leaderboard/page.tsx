'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Medal } from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { useStudent } from '@/components/auth/StudentProvider';
import { learningRequest } from '@/components/learning/use-learning';

type Ranking = { rank: number; nickname: string; xp: number; own: boolean };

export default function LeaderboardPage() {
  const { profile, xp } = useStudent();
  const [rows, setRows] = useState<Ranking[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active: AbortController | undefined;
    const load = () => {
      if (document.hidden) return;
      active?.abort();
      const controller = new AbortController();
      active = controller;
      void learningRequest('/api/student/xp?leaderboard=1', { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted) { setRows(data.ranking); setError(''); } })
        .catch(error => { if (!controller.signal.aborted) setError(error.message); });
    };
    load();
    window.addEventListener('focus', load);
    window.addEventListener('student-xp-changed', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      active?.abort();
      window.removeEventListener('focus', load);
      window.removeEventListener('student-xp-changed', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [profile.id, profile.is_public]);
  return <PageShell>
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="flex items-center gap-2 text-2xl font-bold"><Medal className="text-[#B6F36A]" /> XP Leaderboard</h1>
          <p className="mt-1 text-sm text-[#9B9CAA]">All-time XP</p></div>
        <div className="rounded-xl border border-[#333643] bg-[#1D1F26] px-4 py-3">
          <p className="text-xs text-[#B4B5C2]">Your XP</p>
          <p className="text-lg font-bold text-[#B6F36A]">{xp?.toLocaleString('en-IN') ?? '--'}</p>
        </div>
      </header>
      {!profile.is_public && <p className="text-sm text-[#B4B5C2]">Your XP is private. <Link href="/settings" className="text-[#B6F36A] underline">Manage visibility</Link></p>}
      {error ? <p role="alert" className="text-sm text-[#FF826C]">{error}</p> :
        rows === null ? <p role="status">Loading leaderboard…</p> :
        !rows.length ? <p className="text-sm text-[#B4B5C2]">No public XP scores yet.</p> :
        <div className="overflow-x-auto rounded-xl border border-[#333643] bg-[#1D1F26]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#333643] text-[#B4B5C2]"><tr>
              <th scope="col" className="p-4">Rank</th><th scope="col" className="p-4">Student</th><th scope="col" className="p-4 text-right">XP</th>
            </tr></thead>
            <tbody>{rows.map((row, index) => <tr key={index} className={row.own ? 'border-b border-[#333643] bg-[#B6F36A]/10' : 'border-b border-[#333643]'}>
              <td className="p-4 tabular-nums">{row.rank}</td>
              <td className="break-words p-4 font-medium">{row.nickname}{row.own && <span className="ml-2 text-xs text-[#B6F36A]">You</span>}</td>
              <td className="p-4 text-right font-bold tabular-nums">{row.xp.toLocaleString('en-IN')}</td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>
  </PageShell>;
}
