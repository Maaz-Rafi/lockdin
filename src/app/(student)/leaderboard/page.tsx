'use client';

import { useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import Link from 'next/link';
import { Crown, Medal, Swords, Users } from 'lucide-react';
import { studentDisplayName } from '@/lib/auth/display-name';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { XpGuide } from '@/components/ui/XpGuide';
import { PageShell } from '@/components/layout/PageShell';
import { useStudent } from '@/components/auth/StudentProvider';
import { useMembershipTier } from '@/components/billing/MembershipIdentity';
import { learningRequest } from '@/components/learning/use-learning';
import { keep, peek } from '@/lib/client-cache';

type Ranking = {
  rank: number;
  nickname: string;
  xp: number;
  own: boolean;
  avatar_seed?: string | null;
  avatar_key?: string | null;
  avatar_url?: string | null;
  avatar_status?: 'preset' | 'approved' | 'rejected' | null;
};

export default function LeaderboardPage() {
  const { profile, xp } = useStudent();
  const { tier } = useMembershipTier();
  const [rows, setRows] = useState<Ranking[] | null>(() => peek<Ranking[]>('leaderboard:' + profile.id));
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
            keep('leaderboard:' + profile.id, data.ranking);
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
  const myRow = (rows ?? []).find((r) => r.own) ?? null;

  return (
    <PageShell>
      <section className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="type-page-title flex items-center gap-2.5 text-[var(--text)]">
              <Medal size={28} strokeWidth={1.5} className="text-[var(--accent)]" aria-hidden="true" />
              Global XP Leaderboard
            </h1>
            <p className="mt-1 text-sm text-[var(--text-2)]">
              Everyone&apos;s XP, all time. Learn to earn it, help to earn it, battle to steal it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/arena/group"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
            >
              <Users size={15} className="text-[var(--accent)]" aria-hidden="true" />
              <span>Fight for the pot</span>
            </Link>
            <div className="rounded-2xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 px-4 py-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-2)]">
                Your Standing{myRow ? ` · #${myRow.rank}` : ''}
              </p>
              <p className="font-mono text-lg font-bold tabular-nums text-[var(--accent-text)]">
                {xp?.toLocaleString('en-IN') ?? '—'} XP
              </p>
            </div>
          </div>
        </header>

        <XpGuide />

        {!profile.is_public && (
          <p className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text-2)]">
            Your name is hidden on the public board.{' '}
            <Link href="/settings" className="font-semibold text-[var(--accent-text)] underline">
              Switch to public in Settings
            </Link>
          </p>
        )}

        {error ? (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : rows === null ? (
          <Shimmer label="Loading leaderboard…" rows={6} />
        ) : !rows.length ? (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center space-y-2">
            <p className="text-sm text-[var(--text-2)]">No public XP scores yet — take a quiz or challenge friends!</p>
            <Link href="/arena" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-[#202B36]">
              <Swords size={14} /> Open Battle Arena
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Top 3 Global Podium */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {podium.map((row) => (
                <div
                  key={`${row.rank}-${row.nickname}`}
                  className={`rounded-2xl border p-5 space-y-2 ${
                    row.rank === 1
                      ? 'border-[#D89E00] bg-[#D89E00]/10 shadow-sm'
                      : row.own
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--line)] bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 font-mono font-bold tabular-nums text-[var(--text)]">
                      {row.rank === 1 && <Crown size={12} className="text-[#D89E00]" aria-hidden="true" />}
                      #{row.rank}
                    </span>
                    {row.own && (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-text)]">
                        <span>You</span>
                        {tier !== 'free' && (
                          <span style={{ background: 'var(--gold-bg)', color: 'var(--gold)' }} className="rounded-full px-1.5 py-0.5 text-xs font-bold leading-none">
                            LOCKD+
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 pt-1">
                    <StudentAvatar
                      name={row.own ? studentDisplayName(profile) : row.nickname}
                      seed={row.own ? profile.id : row.avatar_seed || row.nickname}
                      avatarKey={row.own ? profile.avatar_key : row.avatar_key}
                      avatarUrl={row.own ? profile.avatar_url : row.avatar_url}
                      avatarStatus={row.own ? profile.avatar_status : row.avatar_status}
                      size="md"
                      goldRing={row.rank === 1}
                    />
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[var(--text)] truncate">
                        {row.own ? `${studentDisplayName(profile)} (You)` : row.nickname}
                      </div>
                      <div className="font-mono text-base font-bold tabular-nums text-[var(--accent-text)]">
                        {row.xp.toLocaleString('en-IN')} XP
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Remaining Global Rows */}
            {remaining.length > 0 && (
              <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--line)] text-xs text-[var(--text-2)]">
                    <tr>
                      <th scope="col" className="p-4">Rank</th>
                      <th scope="col" className="p-4">Student</th>
                      <th scope="col" className="p-4 text-right">All-Time XP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {remaining.map((row) => (
                      <tr
                        key={`${row.rank}-${row.nickname}`}
                        className={row.own ? 'bg-[var(--accent-soft)] font-semibold' : ''}
                      >
                        <td className="p-4 font-mono tabular-nums text-[var(--text-2)]">#{row.rank}</td>
                        <td className="p-4">
                          <div className="flex items-center gap-2.5">
                            <StudentAvatar
                              name={row.own ? studentDisplayName(profile) : row.nickname}
                              seed={row.own ? profile.id : row.avatar_seed || row.nickname}
                              avatarKey={row.own ? profile.avatar_key : row.avatar_key}
                              avatarUrl={row.own ? profile.avatar_url : row.avatar_url}
                              avatarStatus={row.own ? profile.avatar_status : row.avatar_status}
                              size="sm"
                            />
                            <span className="break-words font-medium text-[var(--text)]">{row.nickname}</span>
                            {row.own && (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
                                <span>You</span>
                                {tier !== 'free' && (
                                  <span style={{ background: 'var(--gold-bg)', color: 'var(--gold)' }} className="rounded-full px-1.5 py-0.5 text-xs font-bold leading-none">
                                    LOCKD+
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-4 text-right font-mono font-semibold tabular-nums text-[var(--text)]">
                          {row.xp.toLocaleString('en-IN')} XP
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
