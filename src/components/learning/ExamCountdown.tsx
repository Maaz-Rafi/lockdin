'use client';

import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { examCountdown } from '@/lib/learning/policy.mjs';
import type { ExamEvent } from '@/lib/learning/types';

type CountdownParts = {
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
};

function formatExamDate(startDate: string, startTime: string | null): string {
  const parsed = new Date(`${startDate}T00:00:00+05:30`);
  const formattedDate = Number.isNaN(parsed.getTime())
    ? startDate
    : new Intl.DateTimeFormat('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      }).format(parsed);
  if (!startTime) return formattedDate;
  return `${formattedDate} · ${startTime.slice(0, 5)} IST`;
}

function splitRemaining(
  event: ExamEvent | null,
  now: Date | null,
): CountdownParts | null {
  if (!event || !now) return null;
  const target = Date.parse(
    `${event.start_date}T${event.start_time || '00:00:00'}+05:30`,
  );
  const diff = target - now.getTime();
  if (!Number.isFinite(diff) || diff <= 0) return null;
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
  };
}

export function ExamCountdown({
  variant = 'compact',
  onEventChange,
}: {
  variant?: 'banner' | 'compact' | 'hero';
  onEventChange?: (event: ExamEvent | null) => void;
}) {
  const [event, setEvent] = useState<ExamEvent | null>(null),
    [error, setError] = useState(false),
    [loaded, setLoaded] = useState(false),
    [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    let live = true;
    let loading = false;
    let reloadPending = false;
    const controller = new AbortController();

    async function load() {
      if (!live || document.hidden) return;
      if (loading) {
        reloadPending = true;
        return;
      }
      loading = true;
      try {
        const response = await fetch('/api/exams/featured', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (live) {
          setEvent(data.event);
          onEventChange?.(data.event ?? null);
          setError(false);
        }
      } catch {
        if (live) setError(true);
      } finally {
        if (live) {
          setLoaded(true);
          setNow(new Date());
        }
        loading = false;
        if (reloadPending) {
          reloadPending = false;
          void load();
        }
      }
    }

    void load();

    const tick = setInterval(() => {
      if (!document.hidden) setNow(new Date());
    }, 1000);

    // Realtime delivers calendar changes; keep a slow fallback for disconnects.
    const poll = setInterval(() => {
      void load();
    }, 60000);

    const focus = () => void load();
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);

    let close = () => {};
    // The countdown is on the page first. The live line is loaded after that.
    void import('@/lib/supabase/client').then(({ createClient }) => {
      if (!live) return;
      const db = createClient();
      const channel = db
        .channel('exam-calendar')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'exam_events' },
          () => void load(),
        )
        .subscribe();
      close = () => void db.removeChannel(channel);
    }).catch(() => {
      /* Polling remains available if Realtime is unconfigured. */
    });

    return () => {
      live = false;
      controller.abort();
      clearInterval(tick);
      clearInterval(poll);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
      close();
    };
  }, []);

  const countdown = examCountdown(event, now || new Date(0));
  const remaining = !error && loaded ? splitRemaining(event, now) : null;
  const isUrgent = countdown.days !== null && countdown.days <= 7;

  if (variant === 'hero') {
    const heroDays = remaining?.days ?? (countdown.days !== null ? String(countdown.days).padStart(2, '0') : '—');
    return (
      <div data-testid="exam-countdown" className="flex flex-col gap-2 sm:items-end sm:text-right">
        {!loaded ? (
          <p className="text-sm text-[var(--text-2)]">Loading exam schedule...</p>
        ) : error ? (
          <p className="text-sm text-[var(--text-2)]">That didn&apos;t load. Try again?</p>
        ) : !event ? (
          <p className="text-sm text-[var(--text-2)]">No exams yet. Enjoy it.</p>
        ) : (
          <>
            <div className="type-countdown text-[var(--text)]">{heroDays}</div>
            <div className="text-sm font-medium text-[var(--text-2)]">
              days to <span className="font-semibold text-[var(--text)]">{event.name}</span>
            </div>
            <div className="text-xs text-[var(--text-3)] tabular-nums">
              {formatExamDate(event.start_date, event.start_time)}
            </div>
          </>
        )}
      </div>
    );
  }

  if (variant === 'banner') {
    const units = remaining
      ? [
          { label: 'Days', value: remaining.days, highlight: true },
          { label: 'Hrs', value: remaining.hours, highlight: false },
          { label: 'Min', value: remaining.minutes, highlight: false },
          { label: 'Sec', value: remaining.seconds, highlight: false },
        ]
      : null;

    return (
      <div
        className={`relative overflow-hidden rounded-2xl border bg-[var(--surface)] px-5 py-4 sm:px-6 sm:py-5 transition-colors ${
          isUrgent
            ? 'border-[var(--danger)] shadow-[0_0_35px_rgba(255,130,108,0.08)]'
            : 'border-[var(--line)]'
        }`}
        data-testid="exam-countdown"
      >
        <div
          className={`pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full blur-3xl ${
            isUrgent ? 'bg-[var(--surface-3)]' : 'bg-[var(--accent-soft)]'
          }`}
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  !loaded || error || !event
                    ? 'bg-[var(--text-3)]'
                    : isUrgent
                      ? 'bg-[var(--danger)] animate-pulse'
                      : 'bg-[var(--accent)]'
                }`}
              />
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--text-2)]">
                Next examination
              </span>
              {loaded && !error && event && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    isUrgent
                      ? 'bg-[var(--danger-soft)] text-[var(--danger-text)] border border-[var(--danger)]'
                      : 'bg-[var(--accent-soft)] text-[var(--amber-soft-text)] border border-[var(--accent)]'
                  }`}
                >
                  {countdown.label}
                </span>
              )}
            </div>

            {!loaded ? (
              <p className="text-base font-semibold text-[var(--text-2)]">
                Loading exam schedule...
              </p>
            ) : error ? (
              <p className="text-base font-semibold text-[var(--text-2)]">
                That didn&apos;t load. Try again?
              </p>
            ) : !event ? (
              <p className="text-base font-semibold text-[var(--text)]">
                No exams yet. Enjoy it.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base sm:text-lg font-bold tracking-tight text-[var(--text)]">
                    {event.name}
                  </p>
                  <span className="rounded-md border border-[var(--accent)] bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-text)]">
                    Semester {event.semester}
                  </span>
                </div>
                <p className="flex items-center gap-1.5 text-xs text-[var(--text-2)]">
                  <CalendarClock className="h-3.5 w-3.5 text-[var(--text-2)]" />
                  <span>{formatExamDate(event.start_date, event.start_time)}</span>
                </p>
              </>
            )}
          </div>

          {units && (
            <div
              className="grid grid-cols-4 gap-2 sm:flex sm:items-center sm:gap-2.5 shrink-0"
              aria-label="Exam countdown timer"
            >
              {units.map((unit) => (
                <div
                  key={unit.label}
                  className={`flex flex-col items-center justify-center rounded-xl border px-3 py-2 min-w-[56px] sm:min-w-[62px] bg-[var(--bg)] ${
                    unit.highlight
                      ? isUrgent
                        ? 'border-[var(--danger)]'
                        : 'border-[var(--accent)]'
                      : 'border-[var(--line)]'
                  }`}
                >
                  <span
                    className={`font-mono text-xl sm:text-2xl font-extrabold tabular-nums leading-none ${
                      unit.highlight
                        ? isUrgent
                          ? 'text-[var(--danger)]'
                          : 'text-[var(--accent)]'
                        : 'text-[var(--text)]'
                    }`}
                  >
                    {unit.value}
                  </span>
                  <span className="mt-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-2)]">
                    {unit.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-3.5 rounded-xl border bg-[var(--bg)] px-4 py-3.5 ${
        isUrgent ? 'border-[var(--danger)]' : 'border-[var(--line)]'
      }`}
      data-testid="exam-countdown"
    >
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
          isUrgent
            ? 'border-[var(--danger)] bg-[var(--surface-3)] text-[var(--danger)]'
            : 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
        }`}
      >
        <CalendarClock className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--text-2)]">
          Next examination
        </p>
        <p className="text-lg font-bold tracking-tight text-[var(--text)] tabular-nums">
          {!loaded
            ? 'Loading exam schedule...'
            : error
              ? "That didn't load. Try again?"
              : event
                ? countdown.label
                : 'No exams yet. Enjoy it.'}
        </p>
        {event && !error && (
          <>
            <p className="truncate text-xs font-medium text-[var(--danger)]">
              {event.name} · Semester {event.semester}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-2)]">
              {formatExamDate(event.start_date, event.start_time)}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
