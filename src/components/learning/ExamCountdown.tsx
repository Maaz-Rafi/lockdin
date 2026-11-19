'use client';
import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { examCountdown } from '@/lib/learning/policy.mjs';
import type { ExamEvent } from '@/lib/learning/types';
import { createClient } from '@/lib/supabase/client';
export function ExamCountdown() {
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
    // Realtime delivers calendar changes; keep a slow fallback for disconnects.
    const timer = setInterval(() => {
      setNow(new Date());
      void load();
    }, 60000);
    const focus = () => void load();
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    let db: ReturnType<typeof createClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createClient>['channel']> | null =
      null;
    try {
      db = createClient();
      channel = db
        .channel('exam-calendar')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'exam_events' },
          () => void load(),
        )
        .subscribe();
    } catch {
      /* Polling remains available if Realtime is unconfigured. */
    }
    return () => {
      live = false;
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
      if (db && channel) void db.removeChannel(channel);
    };
  }, []);
  const countdown = examCountdown(event, now || new Date(0));
  return (
    <div
      className="flex items-center gap-3 rounded-xl border border-[#2A2C35] bg-[#111218]/90 p-4"
      data-testid="exam-countdown"
    >
      <CalendarClock className="h-6 w-6 shrink-0 text-[#FF826C]" />
      <div>
        <p className="text-[10px] uppercase tracking-wider text-[#9B9CAA]">
          Next examination
        </p>
        <p className="text-lg font-semibold">
          {!loaded
            ? 'Loading calendar…'
            : error
              ? 'Calendar unavailable'
              : countdown.label}
        </p>
        {event && !error && (
          <>
            <p className="text-xs text-[#FF826C]">
              {event.name} · Semester {event.semester}
            </p>
            <p className="mt-1 text-[10px] text-[#9B9CAA]">
              {event.start_date}
              {event.start_time
                ? ` · ${event.start_time.slice(0, 5)} IST`
                : ' · Date only · Asia/Kolkata'}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
