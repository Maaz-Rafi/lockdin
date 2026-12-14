'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Medal } from 'lucide-react';
import { PageShell } from '@/components/layout/PageShell';
import { useStudent } from '@/components/auth/StudentProvider';
import { useMembershipTier } from '@/components/billing/MembershipIdentity';
import { learningRequest } from '@/components/learning/use-learning';

type Ranking = { rank: number; nickname: string; xp: number; own: boolean };

export default function LeaderboardPage() {
  const { profile, xp } = useStudent();
  const { tier } = useMembershipTier();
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
        .then((data) => {
          if (!controller.signal.aborted) {
            setRows(data.ranking);
            setError('');
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted) setError(err.message);
        });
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

  const podium = (rows ?? []).slice(0, 3);
  const remaining = (rows ?? []).slice(3);

  return (
    <PageShell>
      <section className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="type-page-title flex items-center gap-2.5 text-[var(--text)]">
              <Medal size={28} strokeWidth={1.5} className="text-[var(--accent)]" aria-hidden="true" />
              XP Leaderboard
            </h1>
            <p className="mt-1 text-sm text-[var(--text-2)]">All-time XP</p>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
            <p className="text-xs text-[var(--text-2)]">Your XP</p>
            <p className="font-mono text-lg font-medium tabular-nums text-[var(--accent)]">
              {xp?.toLocaleString('en-IN') ?? '—'}
            </p>
          </div>
        </header>

        {!profile.is_public && (
          <p className="text-sm text-[var(--text-2)]">
            Your XP is private.{' '}
            <Link href="/settings" className="font-medium text-[var(--accent)] underline">
              Manage visibility
            </Link>
          </p>
        )}

        {error ? (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : rows === null ? (
          <p role="status" className="text-sm text-[var(--text-2)]">
            Loading leaderboard…
          </p>
        ) : !rows.length ? (
          <p className="text-sm text-[var(--text-2)]">No public XP scores yet.</p>
        ) : (
          <div className="space-y-5">
            {/* Simple podium for top 3 */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {podium.map((row) => (
                <div
                  key={row.rank}
                  className={`rounded-2xl border p-4 ${
                    row.own
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--line)] bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-[var(--text-2)]">
                    <span className="font-mono font-medium tabular-nums">#{row.rank}</span>
                    {row.own && (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent)]">
                        <span>You</span>
                        {tier !== 'free' && (
                          <span style={{ background: 'var(--gold-bg)', color: 'var(--gold)' }} className="rounded-full px-1.5 py-0.5 text-xs font-bold leading-none">
                            LOCKD+
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 text-base font-semibold text-[var(--text)] truncate">
                    {row.nickname}
                  </div>
                  <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[var(--accent)]">
                    {row.xp.toLocaleString('en-IN')} XP
                  </div>
                </div>
              ))}
            </div>

            {/* Remaining users as rows */}
            {remaining.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--line)] text-xs text-[var(--text-2)]">
                    <tr>
                      <th scope="col" className="p-4">Rank</th>
                      <th scope="col" className="p-4">Student</th>
                      <th scope="col" className="p-4 text-right">XP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {remaining.map((row) => (
                      <tr
                        key={row.rank}
                        className={row.own ? 'bg-[var(--accent-soft)]' : ''}
                      >
                        <td className="p-4 font-mono tabular-nums text-[var(--text-2)]">{row.rank}</td>
                        <td className="break-words p-4 font-medium text-[var(--text)]">
                          {row.nickname}
                          {row.own && (
                            <span className="ml-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
                              <span>You</span>
                              {tier !== 'free' && (
                                <span style={{ background: 'var(--gold-bg)', color: 'var(--gold)' }} className="rounded-full px-1.5 py-0.5 text-xs font-bold leading-none">
                                  LOCKD+
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="p-4 text-right font-mono font-medium tabular-nums text-[var(--text)]">
                          {row.xp.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </PageShell>
  );
}
