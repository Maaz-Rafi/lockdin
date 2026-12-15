'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Brain, FileQuestion, Loader2, MessageSquare, ShieldAlert, Sparkles, Swords } from 'lucide-react';
import { TeachBackModal } from './TeachBackModal';

interface ConceptNotePayload {
  topic: { id: string; name: string; subjectName: string; subjectSlug: string; chapterId: string | null };
  note: {
    id: string;
    title: string;
    content: string;
    sourceReferences: Array<{ citation?: string; title?: string; page?: number | null }>;
    status: 'approved' | 'draft';
  } | null;
  entitlement: { allowed: boolean; reason?: string; remainingCredits?: number | null };
}

interface ExamQuestionItem {
  id: string;
  question_text: string;
  difficulty: string;
  suggested_marks: number | null;
  expected_length: string;
  source_kind: string;
  source_label: string;
  relevance_reason: string;
  is_draft: boolean;
}

export function TopicDepthPanel({
  topicId,
  topicTitle,
  rescueKit,
}: {
  topicId: string | null;
  topicTitle: string | null;
  rescueKit?: { status: string; available: boolean; isOpen?: boolean } | null;
}) {
  const router = useRouter();
  const [section, setSection] = useState<'notes' | 'questions'>('notes');
  const [noteData, setNoteData] = useState<ConceptNotePayload | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState<'quiz' | 'battle' | null>(null);
  const [teachBackOpen, setTeachBackOpen] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!topicId) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
    }, 0);
    void Promise.all([
      fetch(`/api/guide/topics/${encodeURIComponent(topicId)}/concept-notes`, { signal: controller.signal }).then((r) => r.json()),
      fetch(`/api/guide/topics/${encodeURIComponent(topicId)}/exam-questions`, { signal: controller.signal }).then((r) => r.json()),
    ])
      .then(([notesRes, qRes]) => {
        if (controller.signal.aborted) return;
        if (!notesRes.error) setNoteData(notesRes);
        if (!qRes.error) setQuestions(qRes.questions ?? []);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Could not load topic study depth.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [topicId]);

  const draftNotes = async () => {
    if (!topicId || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/guide/topics/${encodeURIComponent(topicId)}/concept-notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: crypto.randomUUID() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not draft concept notes.');
      setNoteData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not draft concept notes.');
    } finally {
      setBusy(false);
    }
  };

  const draftQuestions = async () => {
    if (!topicId || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/guide/topics/${encodeURIComponent(topicId)}/exam-questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: crypto.randomUUID() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not draft likely exam questions.');
      setQuestions((prev) => [...(json.drafts ?? []), ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not draft likely exam questions.');
    } finally {
      setBusy(false);
    }
  };

  const handleHandoff = async (target: 'quiz' | 'battle') => {
    if (!topicId || handoffBusy) return;
    setHandoffBusy(target);
    setError('');
    try {
      const res = await fetch('/api/guide/quiz/handoff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId, target, difficulty: 'medium', count: 5 }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not open arena.');
      router.push(json.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open arena.');
      setHandoffBusy(null);
    }
  };

  if (!topicId) return null;

  return (
    <section
      aria-label="Topic study depth"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-[var(--text)] truncate">
            {topicTitle || noteData?.topic.name || 'Topic depth'}
          </h2>
          <p className="text-xs text-[var(--text-2)]">
            Grounded concept notes, likely exam questions, and instant practice
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTeachBackOpen(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--blue)]"
          >
            <MessageSquare size={14} />
            Teach it to Lockie
          </button>
          <button
            type="button"
            disabled={handoffBusy !== null}
            onClick={() => void handleHandoff('quiz')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-semibold text-[var(--on-accent)] hover:opacity-95 disabled:opacity-60"
          >
            {handoffBusy === 'quiz' ? <Loader2 size={14} className="animate-spin" /> : <Brain size={14} />}
            Practice this topic
          </button>
          <button
            type="button"
            disabled={handoffBusy !== null}
            onClick={() => void handleHandoff('battle')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--blue)] disabled:opacity-60"
          >
            {handoffBusy === 'battle' ? <Loader2 size={14} className="animate-spin" /> : <Swords size={14} />}
            Challenge someone
          </button>
        </div>
      </div>

      {rescueKit?.available && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert size={18} className="shrink-0 text-[var(--accent-text)]" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--text)]">
                Pre-exam Rescue Kit ({rescueKit.status})
              </p>
              <p className="text-xs text-[var(--text-2)]">
                High-yield revision cards and last-night traps are active for this exam window.
              </p>
            </div>
          </div>
          <Link
            href="/rescue-kit"
            className="inline-flex min-h-11 items-center rounded-xl border border-[var(--accent)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text)]"
          >
            Open Rescue Kit
          </Link>
        </div>
      )}

      <div role="tablist" aria-label="Topic depth sections" className="flex gap-2 border-b border-[var(--border)] pb-2">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'notes'}
          onClick={() => setSection('notes')}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold ${
            section === 'notes'
              ? 'bg-[var(--blue-soft)] text-[var(--text)] border border-[var(--blue)]/40'
              : 'text-[var(--text-2)] hover:text-[var(--text)]'
          }`}
        >
          <BookOpen size={14} />
          Concept notes
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'questions'}
          onClick={() => setSection('questions')}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold ${
            section === 'questions'
              ? 'bg-[var(--blue-soft)] text-[var(--text)] border border-[var(--blue)]/40'
              : 'text-[var(--text-2)] hover:text-[var(--text)]'
          }`}
        >
          <FileQuestion size={14} />
          Likely exam questions ({questions.length})
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-[var(--danger-text)]">
          {error}
        </p>
      )}

      {loading ? (
        <div className="space-y-2 py-2">
          <div className="h-3.5 w-3/4 rounded bg-[var(--surface-3)]" />
          <div className="h-3.5 w-full rounded bg-[var(--surface-3)]" />
          <div className="h-3.5 w-2/3 rounded bg-[var(--surface-3)]" />
        </div>
      ) : section === 'notes' ? (
        noteData?.note ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-2)]">
                {noteData.note.status === 'approved' ? 'Approved concept notes' : 'Draft awaiting review'}
              </span>
            </div>
            <div className="type-notes whitespace-pre-wrap text-[var(--text)]">
              {noteData.note.content}
            </div>
            {noteData.note.sourceReferences?.length > 0 && (
              <p className="text-xs text-[var(--text-2)]">
                Sources:{' '}
                {noteData.note.sourceReferences
                  .map((r) => r.citation || `${r.title ?? 'Course material'}${r.page ? ` · p.${r.page}` : ''}`)
                  .join(' · ')}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3 py-1">
            <p className="text-sm text-[var(--text-2)]">
              No published concept notes for this topic yet.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void draftNotes()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 text-xs font-semibold text-[var(--text)] hover:border-[var(--blue)] disabled:opacity-60"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              Draft concept notes from course files
            </button>
          </div>
        )
      ) : (
        <div className="space-y-3">
          {questions.length === 0 ? (
            <p className="text-sm text-[var(--text-2)]">
              No verified past-paper or question-bank items linked to this topic yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {questions.map((q) => (
                <li key={q.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-medium text-[var(--text)]">
                      {q.source_label}
                    </span>
                    <span className="capitalize text-[var(--text-2)]">{q.difficulty}</span>
                    {q.suggested_marks != null && (
                      <span className="text-[var(--text-2)]">{q.suggested_marks} marks</span>
                    )}
                  </div>
                  <p className="type-notes text-[var(--text)]">{q.question_text}</p>
                  {q.relevance_reason && (
                    <p className="text-xs text-[var(--text-2)]">{q.relevance_reason}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void draftQuestions()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 text-xs font-semibold text-[var(--text)] hover:border-[var(--blue)] disabled:opacity-60"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            Draft likely exam questions
          </button>
        </div>
      )}
      {teachBackOpen && topicId && (
        <TeachBackModal
          topicId={topicId}
          topicTitle={topicTitle || noteData?.topic.name || 'Topic'}
          onClose={() => setTeachBackOpen(false)}
        />
      )}
    </section>
  );
}
