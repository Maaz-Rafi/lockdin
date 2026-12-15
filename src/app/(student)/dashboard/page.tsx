'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Trophy } from 'lucide-react';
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
import { PageShell } from '@/components/layout/PageShell';
import { button, card, primary } from '@/components/hub/ui';

function ProgressRing({ percent }: { percent: number }) {
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
      <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-90" aria-hidden="true">
        <circle cx="20" cy="20" r={radius} fill="none" stroke="var(--line)" strokeWidth="3.5" />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke="var(--progress)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="font-mono text-xs font-medium tabular-nums text-[var(--text)] sr-only">
        {percent}%
      </span>
    </div>
  );
}

export default function DashboardPage() {
  const { profile, xp } = useStudent();
  const { data: learning, loading, error, refresh } = useDashboardCatalog();
  const [featuredExam, setFeaturedExam] = useState<ExamEvent | null>(null);
  const subjects = learning?.subjects || [];
  const nextExamDays = useMemo(() => {
    if (!featuredExam) return null;
    const computed = examCountdown(featuredExam, new Date());
    return typeof computed?.days === 'number' && computed.days >= 0 ? computed.days : null;
  }, [featuredExam]);

  const { subjectStats, resumeTarget } = useMemo(() => {
    const stats = new Map<string, { chapters: number; completedChapters: number; topics: number; completed: number }>();
    if (!learning) return { subjectStats: stats, resumeTarget: null };

    const subjectById = new Map(learning.subjects.map((s) => [s.id, s]));
    const chapterById = new Map(learning.chapters.map((c) => [c.id, c]));
    const completed = new Set(learning.progress);
    const completedChaptersSet = new Set(
      'chapterProgress' in learning && Array.isArray(learning.chapterProgress) ? learning.chapterProgress : [],
    );

    for (const subject of learning.subjects) {
      stats.set(subject.id, { chapters: 0, completedChapters: 0, topics: 0, completed: 0 });
    }
    for (const chapter of learning.chapters) {
      const entry = stats.get(chapter.subject_id);
      if (entry) {
        entry.chapters += 1;
        if (completedChaptersSet.has(chapter.id)) entry.completedChapters += 1;
      }
    }

    let nextIncomplete: { href: string; label: string; detail: string } | null = null;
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
            detail: `${subject.name} · ${topic.name}`,
          };
        }
      }
    }

    return { subjectStats: stats, resumeTarget: nextIncomplete };
  }, [learning]);

  const lockInHref = resumeTarget?.href ?? '/subjects';

  return (
    <PageShell>
      <DashboardIntroduction />
      <div className="space-y-8">
        {/* 1 & 2 & 3: Personal greeting + Exam countdown hero + Single primary Lock in button */}
        <section className={`${card} p-6 sm:p-8`}>
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="text-sm font-medium text-[var(--text-2)]">
                  BBA · Semester {profile.semester}
                </p>
                <LivePresencePill variant="hero" nextExamDays={nextExamDays} />
              </div>
              <h1 className="type-page-title text-[var(--text)]">
                Hey {studentDisplayName(profile)}, time to lock in.
              </h1>
              <p className="text-base text-[var(--text-2)] max-w-xl">
                Browse your subjects, review course material, and plan your study tasks.
              </p>
              <div className="pt-2">
                <Link href={lockInHref} className={primary}>
                  <span>Lock in</span>
                  <ArrowRight size={18} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <ExamCountdown variant="hero" onEventChange={setFeaturedExam} />
          </div>
        </section>

        <Announcements />

        {/* 4: Pick up where you left off */}
        <section className={`${card} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
          <div className="min-w-0">
            <h2 className="type-card-title text-[var(--text)]">Pick up where you left off</h2>
            <p className="text-sm text-[var(--text-2)] truncate">
              {resumeTarget
                ? `${resumeTarget.label} — ${resumeTarget.detail}`
                : 'Continue through your semester chapters and notes.'}
            </p>
          </div>
          <Link href={lockInHref} className={`${button} shrink-0`}>
            <span>Continue</span>
            <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </section>

        {/* 5: My Tasks as a plain list with inline add field */}
        <Tasks subjects={subjects} />

        {/* 6: Four quick actions (no icon tiles, no LIVE/SOLO/VAULT/URGENT tags) */}
        <section aria-label="Quick actions" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: '/arena', title: 'Battle Arena', desc: 'Challenge classmates in reviewed syllabus battles.' },
            { href: '/quiz', title: 'Solo Quiz Arena', desc: 'Practice 5, 10, or 15 questions by topic.' },
            { href: '/vault', title: 'The Notes Vault', desc: 'Professor PPTs, formula sheets, past papers.' },
            { href: '/rescue-kit', title: 'Last-Night Rescue Kit', desc: 'Short cards, the traps, and a checklist.' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex flex-col justify-between gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--blue)] hover:bg-[var(--surface-3)]"
            >
              <div>
                <div className="type-card-title text-[var(--text)]">{item.title}</div>
                <p className="mt-1 text-sm text-[var(--text-2)]">{item.desc}</p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--blue)]">
                Open <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </section>

        {/* 7 & 8: Subject Command Center + Leaderboard Preview */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="type-section-title text-[var(--text)]">Subject Command Center</h2>
                <p className="text-sm text-[var(--text-2)]">
                  {learning?.semesters?.find((item) => item.is_current)?.name
                    ? `${learning.semesters.find((item) => item.is_current)!.name} Curriculum Progress`
                    : `Semester ${profile.semester} Curriculum Progress`}
                </p>
              </div>
              <Link href="/subjects" className={`${button} shrink-0`}>
                <span>All subjects</span>
                <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>

            {loading && !learning ? (
              <div className={`${card} space-y-3`} role="status">
                <div className="h-5 w-1/2 rounded bg-[var(--surface-3)]" />
                <div className="h-5 w-2/3 rounded bg-[var(--surface-3)]" />
                <div className="h-5 w-1/3 rounded bg-[var(--surface-3)]" />
              </div>
            ) : error && !learning ? (
              <div className={`${card} flex flex-wrap items-center justify-between gap-3`} role="alert">
                <p className="text-sm text-[var(--text-2)]">That didn&apos;t load. Try again?</p>
                <button type="button" onClick={() => void refresh(true)} className={button}>
                  Try again
                </button>
              </div>
            ) : subjects.length === 0 ? (
              <div className={card}>
                <p className="text-sm text-[var(--text-2)]">No subjects published for this semester yet.</p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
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
                      className="flex min-h-11 items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--surface-3)] first:rounded-t-2xl last:rounded-b-2xl"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <ProgressRing percent={percent} />
                        <div className="min-w-0">
                          <div className="text-base font-semibold text-[var(--text)] truncate">{subj.name}</div>
                          <div className="text-xs text-[var(--text-2)] tabular-nums">
                            {subj.code} · {stats?.chapters ?? 0} Chapters
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-sm font-medium tabular-nums text-[var(--text)]">
                          {percent}%
                        </span>
                        <ArrowRight size={16} strokeWidth={1.5} className="text-[var(--text-2)]" aria-hidden="true" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="space-y-4">
            <section className={`${card} space-y-3`}>
              <div className="flex items-center justify-between">
                <h2 className="type-card-title flex items-center gap-2 text-[var(--text)]">
                  <Trophy size={18} strokeWidth={1.5} className="text-[var(--blue-deco)]" aria-hidden="true" />
                  Leaderboard
                </h2>
                <Link href="/leaderboard" className="text-xs font-semibold text-[var(--blue)] hover:underline">
                  Full board
                </Link>
              </div>
              <div className="divide-y divide-[var(--line)] text-sm">
                <div className="flex items-center justify-between py-2 text-[var(--text-2)]">
                  <span>Top 3 cohort leaders</span>
                  <Link href="/leaderboard" className="text-xs font-medium text-[var(--blue)] hover:underline">
                    View ranks
                  </Link>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-[var(--blue-soft)] px-2.5 py-2 font-medium text-[var(--text)]">
                  <span>You ({studentDisplayName(profile)})</span>
                  <span data-testid="dashboard-total-xp" className="font-mono font-semibold tabular-nums text-[var(--accent-text)]">
                    {xp ?? '—'} XP
                  </span>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    </PageShell>
  );
}
