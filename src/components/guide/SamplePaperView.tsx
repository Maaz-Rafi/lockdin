'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock, Play, Sparkles } from 'lucide-react';
import { GuideMarkdown } from './GuideMarkdown';
import { MarkingCard } from './LockieCards';

interface PaperQuestion {
  id: string;
  topicId: string | null;
  topicTitle: string;
  questionType: 'mcq' | 'short_answer';
  marks: number;
  prompt: string;
  options?: string[];
  sourceLabel: string;
}

interface TopicBreakdownRow {
  topicId: string | null;
  topicTitle: string;
  earned: number;
  possible: number;
  percent: number;
  weak: boolean;
}

export function SamplePaperView({
  subjectId,
  subjectName,
  examType,
  onFixWeakTopic,
}: {
  subjectId: string;
  subjectName: string;
  /** Keeps the paper inside this exam's syllabus. */
  examType?: 'mid_sem' | 'end_sem' | 'general';
  onFixWeakTopic?: (topicId: string) => void;
}) {
  const [attempt, setAttempt] = useState<{
    id: string;
    title: string;
    duration_minutes: number;
    max_score: number;
  } | null>(null);
  const [questions, setQuestions] = useState<PaperQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [result, setResult] = useState<{
    score: number;
    maxScore: number;
    topicBreakdown: TopicBreakdownRow[];
    results?: Array<{ questionId: string; prompt: string; earned: number; possible: number; marking: Record<string, unknown> | null }>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [upgradePrompt, setUpgradePrompt] = useState('');
  const [error, setError] = useState('');

  const submitPaper = async () => {
    if (!attempt || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/guide/sample-paper/${encodeURIComponent(attempt.id)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not submit sample paper.');
      setResult(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission error.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!attempt || result || secondsLeft <= 0) return;
    const t = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void submitPaper();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, result, secondsLeft]);

  const startPaper = async () => {
    setBusy(true);
    setError('');
    setUpgradePrompt('');
    setResult(null);
    setAnswers({});
    try {
      const res = await fetch('/api/guide/sample-paper/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subjectId, examType, questionCount: 6, durationMinutes: 20 }),
      });
      const json = await res.json();
      if (res.status === 402) {
        setUpgradePrompt(json.entitlement?.message || 'Daily sample paper limit reached.');
        return;
      }
      if (!res.ok) throw new Error(json.error || 'Could not start timed sample paper.');
      setAttempt(json.attempt);
      setQuestions(json.questions ?? []);
      setSecondsLeft((json.attempt?.duration_minutes ?? 20) * 60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load paper.');
    } finally {
      setBusy(false);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (result) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
          <p className="text-xs font-semibold uppercase text-[var(--accent-text)]">Sample Paper Complete</p>
          <p className="mt-1 font-display text-2xl font-bold text-[var(--text)]">
            {result.score} / {result.maxScore} marks
          </p>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase text-[var(--text-2)]">Topic Breakdown</h4>
          {result.topicBreakdown.map((row, idx) => (
            <div
              key={idx}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3"
            >
              <div>
                <p className="text-xs font-semibold text-[var(--text)]">{row.topicTitle}</p>
                <p className="text-[11px] text-[var(--text-2)]">
                  {row.earned}/{row.possible} marks ({row.percent}%)
                </p>
              </div>
              {row.weak && row.topicId && onFixWeakTopic && (
                <button
                  type="button"
                  onClick={() => onFixWeakTopic(row.topicId!)}
                  className="rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-bold text-[#202B36]"
                >
                  Fix weak spot with Lockie
                </button>
              )}
            </div>
          ))}
        </div>

        {(result.results ?? [])
          .filter((r) => r.marking)
          .map((r) => (
            <div key={r.questionId} className="space-y-2">
              <GuideMarkdown content={r.prompt} className="text-sm font-semibold text-[var(--text)]" />
              <MarkingCard title={`${r.earned} out of ${r.possible}`} data={{ marking: r.marking, questionId: r.questionId }} />
            </div>
          ))}

        <button
          type="button"
          onClick={() => {
            setAttempt(null);
            setResult(null);
          }}
          className="rounded-xl border border-[var(--border)] px-3.5 py-2 text-xs font-semibold text-[var(--text)]"
        >
          Back to generator
        </button>
      </div>
    );
  }

  if (attempt && questions.length > 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5">
          <span className="text-xs font-bold text-[var(--text)]">{attempt.title}</span>
          <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[var(--accent-strong)]">
            <Clock className="h-3.5 w-3.5" />
            {formatTimer(secondsLeft)}
          </span>
        </div>

        <div className="space-y-3">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5 space-y-2"
            >
              <div className="flex justify-between text-[11px] text-[var(--text-2)]">
                <span className="font-semibold text-[var(--accent-text)]">
                  Q{idx + 1} · {q.topicTitle}
                </span>
                <span>{q.marks} marks</span>
              </div>
              <div className="text-xs text-[var(--text)]">
                <GuideMarkdown content={q.prompt} />
              </div>

              {q.questionType === 'mcq' && Array.isArray(q.options) ? (
                <div className="space-y-1.5">
                  {q.options.map((opt, optIdx) => {
                    const selected = answers[q.id] === optIdx;
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                        className={`flex w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-xs ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold'
                            : 'border-[var(--border)] bg-[var(--surface)]'
                        }`}
                      >
                        <span className="font-mono font-bold">{String.fromCharCode(65 + optIdx)}.</span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <textarea
                  rows={2}
                  value={String(answers[q.id] ?? '')}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Write your concise exam answer..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)]"
                />
              )}
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void submitPaper()}
          className="w-full rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[#202B36] hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          {busy ? 'Grading paper...' : 'Submit & view breakdown'}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-[var(--accent-strong)]" />
        <h3 className="text-sm font-bold text-[var(--text)]">Timed Sample Paper · {subjectName}</h3>
      </div>
      <p className="text-xs text-[var(--text-2)]">
        20-minute timed check built from your approved course bank & syllabus questions. Shows exact weak topics afterward.
      </p>

      {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
      {upgradePrompt && (
        <div className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-xs space-y-1.5">
          <p className="font-semibold text-[var(--text)]">{upgradePrompt}</p>
          <Link href="/premium" className="inline-block font-bold underline text-[var(--accent-text)]">
            View Launch Pass & LOCKD+ →
          </Link>
        </div>
      )}

      <button
        type="button"
        disabled={busy || !subjectId}
        onClick={() => void startPaper()}
        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[#202B36] hover:bg-[var(--accent-hover)] disabled:opacity-60"
      >
        <Play className="h-3.5 w-3.5" />
        {busy ? 'Preparing paper...' : 'Start timed sample paper'}
      </button>
    </div>
  );
}
