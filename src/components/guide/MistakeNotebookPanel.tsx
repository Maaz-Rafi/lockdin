'use client';

import { useCallback, useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { BookOpen, CheckCircle2, RefreshCw, X } from 'lucide-react';

interface MistakeItem {
  id: string;
  topic_id: string | null;
  original_question: string;
  misconception_summary: string;
  correct_concept_summary: string;
  next_review_at: string;
  interval_days: number;
  status: string;
  topics?: { name?: string } | null;
}

interface MistakesResponse {
  due: MistakeItem[];
  upcoming: MistakeItem[];
  recentlyCorrected: MistakeItem[];
  forgottenTopics: Array<{ topicId: string; topicName: string; count: number }>;
}

export function MistakeNotebookPanel() {
  const [section, setSection] = useState<'due' | 'upcoming' | 'corrected'>('due');
  const [data, setData] = useState<MistakesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/guide/mistakes');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load mistake notebook.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load mistake notebook.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const reviewItem = async (id: string, outcome: 'again' | 'difficult' | 'understood' | 'easy') => {
    setBusyId(id);
    setError('');
    try {
      const res = await fetch(`/api/guide/mistakes/${encodeURIComponent(id)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome, requestId: crypto.randomUUID() }),
      });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || 'Could not save review.');
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save review.');
    } finally {
      setBusyId(null);
    }
  };

  const dismissItem = async (id: string) => {
    setBusyId(id);
    try {
      await fetch(`/api/guide/mistakes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'dismissed' }),
      });
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const items =
    section === 'due'
      ? data?.due ?? []
      : section === 'upcoming'
        ? data?.upcoming ?? []
        : data?.recentlyCorrected ?? [];

  return (
    <section
      id="mistakes"
      aria-label="Mistake Notebook"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--text)]">Mistake Notebook</h2>
          <p className="text-xs text-[var(--text-2)]">
            Spaced-repetition review built from your real quiz and teach-back mistakes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ['due', `Due today (${data?.due.length ?? 0})`],
          ['upcoming', `Upcoming (${data?.upcoming.length ?? 0})`],
          ['corrected', `Recently corrected (${data?.recentlyCorrected.length ?? 0})`],
        ].map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSection(k as typeof section)}
            className={`min-h-11 rounded-xl px-3.5 text-xs font-semibold ${
              section === k
                ? 'bg-[var(--accent-soft)] border border-[var(--accent)]/40 text-[var(--text)]'
                : 'border border-[var(--border)] text-[var(--text-2)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {data?.forgottenTopics?.length ? (
        <p className="text-xs text-[var(--text-2)]">
          Topics you revisit most: {data.forgottenTopics.map((t) => `${t.topicName} (${t.count})`).join(' · ')}
        </p>
      ) : null}

      {error && <p role="alert" className="text-sm text-[var(--danger-text)]">{error}</p>}
      {loading && <Shimmer label="Loading mistakes…" />}

      {!loading && items.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 text-sm text-[var(--text-2)] flex items-center gap-2">
          <CheckCircle2 size={16} className="text-[var(--accent-text)] shrink-0" />
          <span>No mistakes in this section right now. Keep locking in!</span>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)]">
                    <BookOpen size={12} />
                    {item.topics?.name || 'Concept review'} · Interval {item.interval_days}d
                  </span>
                  <p className="mt-1 text-sm font-semibold text-[var(--text)]">{item.original_question}</p>
                </div>
                <button
                  type="button"
                  aria-label="Mark mistake no longer relevant"
                  disabled={busyId === item.id}
                  onClick={() => void dismissItem(item.id)}
                  className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-3)]"
                >
                  <X size={15} />
                </button>
              </div>
              <p className="text-xs text-[var(--danger-text)]">{item.misconception_summary}</p>
              <p className="text-sm text-[var(--text)]">{item.correct_concept_summary}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(['again', 'difficult', 'understood', 'easy'] as const).map((outcome) => (
                  <button
                    key={outcome}
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void reviewItem(item.id, outcome)}
                    className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold capitalize text-[var(--text)] hover:border-[var(--accent)]"
                  >
                    {outcome}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
