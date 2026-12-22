'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, MessageSquare, RotateCcw, X } from 'lucide-react';
import { Lockie } from '@/components/guide/Lockie';
import { GuideMarkdown } from '@/components/guide/GuideMarkdown';

interface TeachBackTurn {
  id: string;
  speaker: 'lockie' | 'student';
  message_content: string;
  turn_index: number;
}

interface TeachBackAssessment {
  coreConceptUnderstood?: boolean;
  terminologyUsedCorrectly?: boolean;
  logicallyStructured?: boolean;
  applicationIncluded?: boolean;
  whatUnderstoodWell?: string;
  whatNeedsImprovement?: string;
  missingPoint?: string;
  modelAnswer?: string;
  recommendedNextAction?: string;
  resultingMastery?: number;
  evidencePassed?: boolean;
}

export function TeachBackModal({
  topicId,
  topicTitle,
  onClose,
  onMasteryUpdated,
}: {
  topicId: string;
  topicTitle: string;
  onClose: () => void;
  onMasteryUpdated?: () => void;
}) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<TeachBackTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [readyToComplete, setReadyToComplete] = useState(false);
  const [assessment, setAssessment] = useState<TeachBackAssessment | null>(null);
  const [showModel, setShowModel] = useState(false);

  const startSession = async () => {
    setBusy(true);
    setError('');
    setAssessment(null);
    setShowModel(false);
    try {
      const res = await fetch('/api/guide/teach-back/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not start Teach-Back.');
      setSessionId(json.session.id);
      setTurns(json.turns ?? []);
      setReadyToComplete(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Teach-Back.');
    } finally {
      setBusy(false);
    }
  };

  const sendTurn = async () => {
    if (!sessionId || !draft.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/guide/teach-back/${encodeURIComponent(sessionId)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer: draft.trim(), requestId: crypto.randomUUID() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not submit explanation.');
      setTurns(json.turns ?? []);
      setReadyToComplete(Boolean(json.readyToComplete));
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit explanation.');
    } finally {
      setBusy(false);
    }
  };

  const finishSession = async () => {
    if (!sessionId || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/guide/teach-back/${encodeURIComponent(sessionId)}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: crypto.randomUUID() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not complete assessment.');
      setAssessment(json.assessment ?? json.session?.assessment_summary ?? null);
      onMasteryUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete assessment.');
    } finally {
      setBusy(false);
    }
  };

  const studentTurnsCount = turns.filter((t) => t.speaker === 'student').length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Teach ${topicTitle} to Lockie`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <Lockie state={busy ? 'thinking' : assessment?.evidencePassed ? 'thumbsup' : 'talking'} size={48} />
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold">Teach it to Lockie</h2>
              <p className="truncate text-xs text-[var(--text-2)]">{topicTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Teach-Back"
            className="grid min-h-11 min-w-11 place-items-center rounded-xl text-[var(--text-2)] hover:bg-[var(--surface-3)]"
          >
            <X size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4">
          {!sessionId ? (
            <div className="space-y-4">
              <p className="text-sm text-[var(--text)]">
                Teaching a concept in your own simple words is the fastest way to spot gaps. Lockie will act like a new student and ask at most one follow-up at a time.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void startSession()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-semibold text-[var(--on-accent)]"
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : <MessageSquare size={15} />}
                Start Teach-Back
              </button>
            </div>
          ) : assessment ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                    <CheckCircle2 size={16} className="text-[var(--accent-text)]" />
                    Feedback Summary
                  </span>
                  <span className="font-mono text-sm font-bold text-[var(--accent-text)]">
                    Mastery: {assessment.resultingMastery ?? 0}%
                  </span>
                </div>
                {assessment.whatUnderstoodWell && (
                  <p className="text-sm"><strong className="font-semibold">What you understood well:</strong> {assessment.whatUnderstoodWell}</p>
                )}
                {assessment.whatNeedsImprovement && (
                  <p className="text-sm"><strong className="font-semibold">What needs improvement:</strong> {assessment.whatNeedsImprovement}</p>
                )}
                {assessment.missingPoint && (
                  <p className="text-sm"><strong className="font-semibold">Key missing point:</strong> {assessment.missingPoint}</p>
                )}
                {assessment.recommendedNextAction && (
                  <p className="text-xs text-[var(--text-2)]">Next step: {assessment.recommendedNextAction}</p>
                )}
              </div>

              {showModel && assessment.modelAnswer && (
                <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-4 text-sm space-y-1">
                  <p className="font-semibold">Short model answer</p>
                  <p className="type-notes">{assessment.modelAnswer}</p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {assessment.modelAnswer && (
                  <button
                    type="button"
                    onClick={() => setShowModel((v) => !v)}
                    className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-xs font-semibold"
                  >
                    {showModel ? 'Hide example answer' : 'See example answer'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void startSession()}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-4 text-xs font-semibold"
                >
                  <RotateCcw size={14} /> Retry
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)]"
                >
                  Save & finish
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`rounded-xl p-3.5 text-sm ${
                    turn.speaker === 'lockie'
                      ? 'border border-[var(--border)] bg-[var(--bg)]'
                      : 'ml-6 bg-[var(--accent-soft)] text-[var(--text)]'
                  }`}
                >
                  <p className="text-xs font-semibold text-[var(--text-2)] mb-1">
                    {turn.speaker === 'lockie' ? 'Lockie' : 'You'}
                  </p>
                  <GuideMarkdown content={turn.message_content} />
                </div>
              ))}

              <div className="space-y-2 pt-2">
                <label htmlFor="teachback-input" className="sr-only">
                  Your explanation for Lockie
                </label>
                <textarea
                  id="teachback-input"
                  rows={3}
                  disabled={busy || readyToComplete}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Explain it simply in your own words..."
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-sm text-[var(--text)]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {studentTurnsCount > 0 ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void finishSession()}
                      className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-xs font-semibold"
                    >
                      Finish &amp; get feedback
                    </button>
                  ) : (
                    <span className="text-xs text-[var(--text-2)]">Simple everyday English works great.</span>
                  )}
                  {!readyToComplete && (
                    <button
                      type="button"
                      disabled={busy || !draft.trim()}
                      onClick={() => void sendTurn()}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)] disabled:opacity-50"
                    >
                      {busy && <Loader2 size={14} className="animate-spin" />}
                      Explain to Lockie
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-[var(--danger-text)]">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
