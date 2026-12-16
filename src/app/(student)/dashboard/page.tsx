'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowRight,
  BookOpen,
  Brain,
  Flame,
  LifeBuoy,
  Swords,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { studentDisplayName } from '@/lib/auth/display-name';
import { Announcements } from '@/components/updates/Announcements';
import { LivePresencePill } from '@/components/updates/StudentPresence';
import { DashboardIntroduction } from '@/components/experience/StudentIntroduction';
import { Tasks } from '@/components/updates/Tasks';
import { ExamCountdown } from '@/components/learning/ExamCountdown';
import { examCountdown } from '@/lib/learning/policy.mjs';
import type { ExamEvent } from '@/lib/learning/types';
import { useDashboardCatalog } from '@/components/learning/use-learning';
import { useStudent } from '@/components/auth/StudentProvider';
import { Lockie } from '@/components/guide/Lockie';
import { StudentAvatar } from '@/components/ui/StudentAvatar';
import { PageShell } from '@/components/layout/PageShell';
import { button, card } from '@/components/hub/ui';

function SubjectRing({ percent }: { percent: number }) {
  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
      <svg width="44" height="44" viewBox="0 0 44 44" className="-rotate-90" aria-hidden="true">
        <circle cx="22" cy="22" r={radius} fill="none" stroke="var(--line)" strokeWidth="3.5" />
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="absolute font-mono text-[11px] font-semibold tabular-nums text-[var(--text)]">
        {percent}%
      </span>
    </div>
  );
}

function DailyFocusRing({ percent }: { percent: number }) {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg width="96" height="96" viewBox="0 0 96 96" className="-rotate-90" aria-hidden="true">
        <circle cx="48" cy="48" r={radius} fill="none" stroke="var(--surface-3)" strokeWidth="8" />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="absolute font-display text-xl font-bold tabular-nums text-[var(--text)]">
        {percent}%
      </span>
    </div>
  );
}

export default function DashboardPage() {
  const { profile, xp, effectiveMode, guideEnabled } = useStudent();
  const { data: learning, loading, error, refresh } = useDashboardCatalog();
  const [featuredExam, setFeaturedExam] = useState<ExamEvent | null>(null);
  const subjects = learning?.subjects || [];
  const nextExamDays = useMemo(() => {
    if (!featuredExam) return null;
    const computed = examCountdown(featuredExam, new Date());
    return typeof computed?.days === 'number' && computed.days >= 0 ? computed.days : null;
  }, [featuredExam]);

  const {
    subjectStats,
    resumeTarget,
    totalChapters,
    completedChapters,
    overallPercent,
  } = useMemo(() => {
    const stats = new Map<string, { chapters: number; completedChapters: number; topics: number; completed: number }>();
    if (!learning) {
      return {
        subjectStats: stats,
        resumeTarget: null,
        totalChapters: 0,
        completedChapters: 0,
        overallPercent: 0,
      };
    }

    const subjectById = new Map(learning.subjects.map((s) => [s.id, s]));
    const chapterById = new Map(learning.chapters.map((c) => [c.id, c]));
    const completed = new Set(learning.progress);
    const completedChaptersSet = new Set(
      'chapterProgress' in learning && Array.isArray(learning.chapterProgress) ? learning.chapterProgress : [],
    );

    for (const subject of learning.subjects) {
      stats.set(subject.id, { chapters: 0, completedChapters: 0, topics: 0, completed: 0 });
    }
    let chapTotal = 0;
    let chapDone = 0;
    for (const chapter of learning.chapters) {
      chapTotal += 1;
      const isDone = completedChaptersSet.has(chapter.id);
      if (isDone) chapDone += 1;
      const entry = stats.get(chapter.subject_id);
      if (entry) {
        entry.chapters += 1;
        if (isDone) entry.completedChapters += 1;
      }
    }

    let nextIncomplete: { href: string; label: string; detail: string; percent: number } | null = null;
    for (const topic of learning.topics) {
      const chapter = chapterById.get(topic.unit_id);
      const subject = chapter ? subjectById.get(chapter.subject_id) : undefined;
      const entry = subject ? stats.get(subject.id) : undefined;
      if (entry) {
        entry.topics += 1;
        if (completed.has(topic.id)) entry.completed += 1;
        else if (!nextIncomplete && subject && chapter) {
          nextIncomplete = {
            href: `/subjects/${subject.slug}/chapters/${chapter.id}`,
            label: chapter.name,
            detail: `${subject.name} · ${topic.chapter_coverage ? 'Chapter syllabus' : topic.name}`,
            percent: chapTotal ? Math.round((chapDone * 100) / chapTotal) : 0,
          };
        }
      }
    }

    return {
      subjectStats: stats,
      resumeTarget: nextIncomplete,
      totalChapters: chapTotal,
      completedChapters: chapDone,
      overallPercent: chapTotal ? Math.round((chapDone * 100) / chapTotal) : 0,
    };
  }, [learning]);

  const continueCard = learning?.continueItem ?? (resumeTarget
    ? {
        href: resumeTarget.href,
        label: resumeTarget.label,
        detail: resumeTarget.detail,
        percent: resumeTarget.percent,
        remainingMinutes: null,
        sourceType: 'chapter' as const,
      }
    : null);

  const lockInHref = continueCard?.href ?? '/subjects';
  const displayName = studentDisplayName(profile);
  const firstName = displayName.split(/\s+/)[0] || displayName;
  const effectiveSemName =
    learning?.effectiveSemester?.name ||
    learning?.semesters?.find((item) => item.id === learning.effectiveSemester?.id)?.name ||
    `Semester ${profile.semester}`;
  const effectiveBatchName = learning?.effectiveSemester?.batchName;
  const streakDays = learning?.studyStreakDays ?? 0;
  const leaderboardTop = learning?.leaderboardTop ?? [];
  const myRank = learning?.myLeaderboardRow;
  const hasWaveAsset = Boolean(learning?.lockieAssets?.hasWave);

  return (
    <PageShell>
      <DashboardIntroduction />
      <div className="space-y-5">
        {/* Top Hero + Daily Focus Grid */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Hero Card (8 cols) */}
          <div className="lg:col-span-8 relative overflow-hidden rounded-2xl border border-[#2C3F52] bg-gradient-to-br from-[#192634] via-[#1F3041] to-[#263C50] p-6 sm:p-7 text-[#F4F6F8] flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -bottom-10 h-60 w-60 rounded-full bg-[#FF9F1C]/15 blur-3xl"
            />
            <div className="relative z-10 max-w-lg space-y-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {streakDays > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF9F1C]/35 bg-[#FF9F1C]/15 px-3 py-1 text-xs font-semibold text-[#FFEACC]">
                    <Flame size={13} className="text-[#FF9F1C]" aria-hidden="true" />
                    {streakDays}-day streak · keep going
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-[#F4F6F8]">
                    <span className="h-2 w-2 rounded-full bg-[#FF9F1C]" aria-hidden="true" />
                    {effectiveBatchName ? `${effectiveBatchName} · ${effectiveSemName}` : effectiveSemName}
                  </span>
                )}
                <LivePresencePill variant="hero" nextExamDays={nextExamDays} />
              </div>

              <h1 className="font-display text-3xl sm:text-4xl font-extrabold leading-[1.08] tracking-tight text-white">
                Hey, {firstName} <span aria-hidden="true">👋</span>
                <br />
                Ready to <span className="text-[#FF9F1C]">lock in?</span>
              </h1>

              <p className="text-sm leading-relaxed text-[#CBD7E2]">
                {totalChapters > 0 ? (
                  <>
                    You&apos;re <strong className="font-semibold text-white">{overallPercent}%</strong> through{' '}
                    {effectiveSemName} ({completedChapters}/{totalChapters} chapters)
                    {featuredExam && nextExamDays !== null
                      ? ` — ${nextExamDays === 0 ? `${featuredExam.name} is today` : `${nextExamDays}d until ${featuredExam.name}`}.`
                      : '.'}
                  </>
                ) : (
                  `Explore ${effectiveSemName} subjects, vault notes, and solo or group quiz arenas.`
                )}
              </p>

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <Link
                  href={lockInHref}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FF9F1C] px-5 py-2.5 text-sm font-bold text-[#202B36] shadow-sm transition-colors hover:bg-[#E88A00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF9F1C]"
                >
                  <span>Lock in</span>
                  <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
                </Link>
                {guideEnabled && (
                  <Link
                    href={effectiveMode === 'guide' ? '/guide' : '/subjects'}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors"
                  >
                    <span>{effectiveMode === 'guide' ? 'Open Guide' : 'View Subjects'}</span>
                  </Link>
                )}
              </div>
            </div>

            {/* Right Lockie Avatar */}
            <div className="relative z-10 hidden sm:flex shrink-0 items-end justify-end self-end">
              {hasWaveAsset ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/lockie/lockie-wave.png"
                  width={168}
                  height={168}
                  alt="Lockie waving hello"
                  className="h-44 w-auto object-contain select-none drop-shadow-lg"
                />
              ) : (
                <Lockie state="greeting" size={160} className="select-none" />
              )}
            </div>
          </div>

          {/* Daily Focus Card (4 cols) */}
          <div className="lg:col-span-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-3)]">
                Daily Focus
              </span>
              <Link
                href={guideEnabled && effectiveMode === 'guide' ? '/guide' : '/subjects'}
                className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1"
              >
                <span>View plan</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>

            <div className="flex items-center gap-4">
              <DailyFocusRing percent={overallPercent} />
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-semibold text-[var(--text)]">
                  {totalChapters > 0 ? 'Semester chapters' : 'Ready to begin'}
                </div>
                <p className="text-xs font-medium text-[var(--text-2)] tabular-nums">
                  {completedChapters} / {totalChapters} chapters completed
                </p>
                {resumeTarget && (
                  <p className="text-xs text-[var(--text-3)] truncate">
                    Next: {resumeTarget.label}
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <TrendingUp size={15} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <div className="min-w-0 text-xs text-[var(--text-2)] truncate">
                  {myRank ? (
                    <>
                      Rank <strong className="font-mono text-[var(--text)]">#{myRank.rank}</strong> ·{' '}
                      <strong className="font-mono text-[var(--accent-text)]">{xp ?? myRank.xp} XP</strong>
                    </>
                  ) : (
                    <>
                      <strong className="font-mono text-[var(--accent-text)]">{xp ?? 0} XP</strong> earned
                    </>
                  )}
                </div>
              </div>
              <div className="shrink-0">
                <ExamCountdown variant="compact" onEventChange={setFeaturedExam} />
              </div>
            </div>
          </div>
        </section>

        <Announcements />

        {/* Single Continue Learning Card (no duplicate strip) */}
        <section
          aria-label="Continue learning"
          className="rounded-2xl border border-[var(--accent)]/45 bg-[var(--surface)] px-4 py-4 sm:px-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--line)] bg-[var(--blue-soft)] text-[var(--blue)]">
              <BookOpen size={18} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-3)]">
                Pick up where you left off
              </div>
              <div className="text-sm font-semibold text-[var(--text)] truncate">
                {continueCard ? continueCard.label : 'Start your next chapter'}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-2)]">
                <span className="truncate">
                  {continueCard ? continueCard.detail : `Explore ${effectiveSemName} chapters & notes.`}
                </span>
                {continueCard?.percent != null && (
                  <span className="font-mono font-semibold tabular-nums text-[var(--text)]">
                    {continueCard.percent}%
                    {continueCard.remainingMinutes ? ` · ~${continueCard.remainingMinutes} mins` : ''}
                  </span>
                )}
              </div>
              {continueCard?.percent != null && (
                <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-[var(--surface-3)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all"
                    style={{ width: `${Math.max(4, Math.min(100, continueCard.percent))}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          <Link
            href={lockInHref}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[#202B36] transition-colors hover:bg-[var(--accent-hover)]"
          >
            <span>Continue</span>
            <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
          </Link>
        </section>

        {/* Mid 3-Column Bento Grid */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* My Tasks */}
          <div className="lg:col-span-5">
            <Tasks subjects={subjects} variant="compact" />
          </div>

          {/* 2x2 Quick Action Tiles */}
          <section
            aria-label="Quick study tools"
            className="lg:col-span-3 grid grid-cols-2 gap-3 content-stretch"
          >
            {[
              {
                href: '/quiz',
                title: 'Quiz Arena',
                desc: 'Self-paced practice',
                icon: Brain,
                iconBg: 'bg-[var(--accent-soft)] text-[var(--accent-text)]',
              },
              {
                href: '/arena',
                title: 'Battle Arena',
                desc: '1v1 & group battles',
                icon: Swords,
                iconBg: 'bg-[var(--blue-soft)] text-[var(--blue)]',
              },
              {
                href: '/vault',
                title: 'The Vault',
                desc: 'Notes & materials',
                icon: Archive,
                iconBg: 'bg-[var(--success-soft)] text-[var(--success-text)]',
              },
              {
                href: '/rescue-kit',
                title: 'Rescue Kit',
                desc: 'One-night revision',
                icon: LifeBuoy,
                iconBg: 'bg-[var(--danger-soft)] text-[var(--danger-text)]',
              },
            ].map((tile) => {
              const Icon = tile.icon;
              return (
                <Link
                  key={tile.href}
                  href={tile.href}
                  className="flex min-h-28 flex-col justify-between rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--blue)] hover:bg-[var(--surface-2)]"
                >
                  <div className={`grid h-9 w-9 place-items-center rounded-xl ${tile.iconBg}`}>
                    <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="space-y-0.5 pt-2">
                    <div className="text-sm font-semibold text-[var(--text)]">{tile.title}</div>
                    <p className="text-xs text-[var(--text-2)]">{tile.desc}</p>
                  </div>
                </Link>
              );
            })}
          </section>

          {/* Leaderboard Preview */}
          <aside className="lg:col-span-4">
            <section className={`${card} h-full flex flex-col justify-between gap-3`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="type-card-title flex items-center gap-2 text-[var(--text)]">
                  <Trophy size={17} strokeWidth={1.75} className="text-[var(--accent)]" aria-hidden="true" />
                  Leaderboard
                </h2>
                <Link href="/leaderboard" className="text-xs font-semibold text-[var(--accent-text)] hover:underline">
                  View all →
                </Link>
              </div>

              {leaderboardTop.length === 0 && !myRank ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--line)] p-4 text-center">
                  <p className="text-xs text-[var(--text-2)]">Complete a quiz or battle to earn XP and climb the board.</p>
                </div>
              ) : (
                <div className="space-y-1.5 text-sm">
                  {leaderboardTop.map((row) => (
                    <div
                      key={`${row.rank}-${row.nickname}`}
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 ${
                        row.own
                          ? 'border border-[var(--accent)]/40 bg-[var(--accent-soft)] font-semibold'
                          : 'bg-[var(--surface-2)]/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-4 font-mono text-xs font-bold tabular-nums text-[var(--text-3)]">
                          {row.rank}
                        </span>
                        <StudentAvatar
                          name={row.own ? displayName : row.nickname}
                          seed={row.own ? profile.id : row.nickname}
                          avatarKey={row.own ? profile.avatar_key : undefined}
                          avatarUrl={row.own ? profile.avatar_url : undefined}
                          avatarStatus={row.own ? profile.avatar_status : undefined}
                          size="xs"
                        />
                        <span className="truncate text-xs font-medium text-[var(--text)]">
                          {row.own ? 'You' : row.nickname}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold tabular-nums text-[var(--accent-text)]">
                        {row.xp}
                      </span>
                    </div>
                  ))}
                  {myRank && !leaderboardTop.some((r) => r.own) && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 font-semibold">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-4 font-mono text-xs font-bold tabular-nums text-[var(--accent-text)]">
                          {myRank.rank}
                        </span>
                        <StudentAvatar
                          name={displayName}
                          seed={profile.id}
                          avatarKey={profile.avatar_key}
                          avatarUrl={profile.avatar_url}
                          avatarStatus={profile.avatar_status}
                          size="xs"
                        />
                        <span className="truncate text-xs text-[var(--text)]">You</span>
                      </div>
                      <span data-testid="dashboard-total-xp" className="font-mono text-xs font-bold tabular-nums text-[var(--accent-text)]">
                        {xp ?? myRank.xp} XP
                      </span>
                    </div>
                  )}
                  {!myRank && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 font-semibold">
                      <span className="text-xs text-[var(--text)]">You ({displayName})</span>
                      <span data-testid="dashboard-total-xp" className="font-mono text-xs font-bold tabular-nums text-[var(--accent-text)]">
                        {xp ?? '—'} XP
                      </span>
                    </div>
                  )}
                </div>
              )}
            </section>
          </aside>
        </div>

        {/* Full-Width Subject Command Center */}
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="type-section-title text-[var(--text)]">
                Subject Command Center{' '}
                <span className="text-sm font-medium text-[var(--text-2)]">· {effectiveSemName}</span>
              </h2>
            </div>
            <Link
              href="/subjects"
              className="text-xs font-semibold text-[var(--accent-text)] hover:underline inline-flex items-center gap-1"
            >
              <span>View all subjects</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {loading && !learning ? (
            <div className="space-y-3" role="status">
              <div className="h-12 w-full rounded-xl bg-[var(--surface-3)]" />
              <div className="h-12 w-full rounded-xl bg-[var(--surface-3)]" />
              <div className="h-12 w-full rounded-xl bg-[var(--surface-3)]" />
            </div>
          ) : error && !learning ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-4" role="alert">
              <p className="text-sm text-[var(--text-2)]">That didn&apos;t load. Try again?</p>
              <button type="button" onClick={() => void refresh(true)} className={button}>
                Try again
              </button>
            </div>
          ) : subjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--line)] p-5 text-sm text-[var(--text-2)]">
              No subjects published for {effectiveSemName} yet. Switch semesters in{' '}
              <Link href="/settings" className="font-semibold text-[var(--blue)] hover:underline">
                Profile Settings
              </Link>{' '}
              or ask your administrator.
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {subjects.map((subj) => {
                const stats = subjectStats.get(subj.id);
                const percent = stats?.chapters
                  ? Math.round((100 * stats.completedChapters) / stats.chapters)
                  : stats?.topics
                    ? Math.round((100 * stats.completed) / stats.topics)
                    : 0;
                return (
                  <Link
                    key={subj.id}
                    href={`/subjects/${subj.slug}`}
                    className="flex min-h-14 items-center justify-between gap-4 py-3.5 px-2 rounded-xl transition-colors hover:bg-[var(--surface-2)]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <SubjectRing percent={percent} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--text)] truncate">{subj.name}</div>
                        <div className="text-xs text-[var(--text-2)] tabular-nums">
                          {subj.code} · {stats?.completedChapters ?? 0} / {stats?.chapters ?? 0} chapters
                        </div>
                      </div>
                    </div>
                    <div className="hidden sm:flex w-44 items-center gap-3 shrink-0">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all"
                          style={{ width: `${Math.max(percent > 0 ? 4 : 0, Math.min(100, percent))}%` }}
                        />
                      </div>
                    </div>
                    <ArrowRight size={16} strokeWidth={1.75} className="shrink-0 text-[var(--text-3)]" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </PageShell>
  );
}
