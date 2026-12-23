'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Layers, Trash2 } from 'lucide-react';
import { FlipCard, ORANGE_BUTTON, PLAIN_BUTTON } from './LockieCards';

interface StudyCard {
  id: string;
  topic_title: string;
  kind: 'flashcard' | 'trick';
  front: string;
  back: string;
  box: number;
  next_review_at: string;
}

const LEVELS = ['Fresh 🐣', 'Warming up 🔥', 'Getting there 💪', 'Nearly locked 🔐', 'Locked in 🧠'];

async function call(method: string, payload?: unknown) {
  const res = await fetch('/api/guide/cards', {
    method,
    cache: 'no-store',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'That did not work. Give it another go.');
  return json;
}

/** The student's own saved flashcards and tricks. Nobody else can see them. */
export function MyCards({ refreshKey }: { refreshKey: number }) {
  const [cards, setCards] = useState<StudyCard[] | null>(null);
  const [error, setError] = useState('');
  const [queue, setQueue] = useState<string[] | null>(null);
  const [total, setTotal] = useState(0);
  const [knewCount, setKnewCount] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [confirmId, setConfirmId] = useState('');
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      const json = await call('GET');
      setCards(json.cards ?? []);
      setNow(Date.now());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your cards could not be loaded.');
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load, refreshKey]);

  const due = (cards ?? []).filter((c) => Date.parse(c.next_review_at) <= now);
  const current = queue?.length ? cards?.find((c) => c.id === queue[0]) : undefined;
  const finished = queue !== null && !current;

  const start = (list: StudyCard[]) => {
    const ids = list.slice(0, 20).map((c) => c.id);
    setQueue(ids);
    setTotal(ids.length);
    setKnewCount(0);
    setFlipped(false);
  };

  const grade = async (knew: boolean) => {
    if (!current || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await call('PATCH', { id: current.id, knew });
      setCards((list) =>
        (list ?? []).map((c) => (c.id === current.id ? { ...c, box: next.box, next_review_at: next.nextReviewAt } : c)),
      );
      setKnewCount((n) => n + (knew ? 1 : 0));
      setFlipped(false);
      setQueue((q) => (q ?? []).slice(1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not save. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    setError('');
    try {
      await call('DELETE', { id });
      setCards((list) => (list ?? []).filter((c) => c.id !== id));
      setQueue((q) => (q ? q.filter((x) => x !== id) : q));
      setConfirmId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not delete. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="my-cards" className="rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="my-cards" className="flex items-center gap-2 font-display text-lg font-bold text-[var(--text)]">
          <Layers className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
          My cards
        </h2>
        {cards && cards.length > 0 && (
          <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--amber-soft-text)]">
            {due.length ? `${due.length} due now` : 'All caught up'} · {cards.length} saved
          </span>
        )}
      </div>
      <p className="mt-1 text-sm text-[var(--text-2)]">
        Only you can see these. Know a card and it chills for longer. Forget it and it comes right back 👀
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-[var(--danger-text)]">
          {error}
        </p>
      )}

      {cards === null ? (
        error ? (
          <button type="button" onClick={() => void load()} className={`mt-3 ${PLAIN_BUTTON}`}>
            Try again
          </button>
        ) : (
          <p className="mt-4 text-sm text-[var(--text-2)]">Shuffling your deck… 🃏</p>
        )
      ) : cards.length === 0 ? (
        <p className="mt-4 rounded-xl bg-[var(--accent-soft)] p-4 text-sm text-[var(--amber-soft-text)]">
          Empty deck, zero aura 😔 Build a trick below, or ask Lockie for flashcards in Guide, and hit &quot;Save to My cards&quot;.
        </p>
      ) : current ? (
        <div className="mx-auto mt-4 max-w-xl">
          <div className="mb-2 flex justify-between gap-3 text-xs font-semibold text-[var(--accent-text)]">
            <span className="truncate">{current.topic_title || (current.kind === 'trick' ? 'Memory trick' : 'Flashcard')}</span>
            <span className="shrink-0 tabular-nums">
              {total - (queue?.length ?? 0) + 1} / {total}
            </span>
          </div>
          <FlipCard front={current.front} back={current.back} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
          <div className="mt-3 flex flex-wrap gap-2">
            {flipped ? (
              <>
                <button type="button" disabled={busy} onClick={() => void grade(true)} className={ORANGE_BUTTON}>
                  Knew it 😎
                </button>
                <button type="button" disabled={busy} onClick={() => void grade(false)} className={PLAIN_BUTTON}>
                  Nope, show me again soon 💀
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setFlipped(true)} className={ORANGE_BUTTON}>
                Show the answer
              </button>
            )}
            <button type="button" onClick={() => setQueue(null)} className={PLAIN_BUTTON}>
              Stop here
            </button>
          </div>
        </div>
      ) : (
        <>
          {finished && (
            <p role="status" className="mt-4 rounded-xl bg-[var(--accent-soft)] p-4 text-sm font-semibold text-[var(--amber-soft-text)]">
              Deck done 🎉 You knew {knewCount} of {total}.{' '}
              {knewCount === total ? 'Brain fully moisturised.' : 'The rest will be back, they hold grudges.'}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => start(due.length ? due : cards)} className={ORANGE_BUTTON}>
              {due.length ? `Revise ${Math.min(20, due.length)} due` : 'Revise anyway'}
            </button>
            <button type="button" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)} className={PLAIN_BUTTON}>
              {showAll ? 'Hide my cards' : 'See all my cards'}
            </button>
          </div>
          {showAll && (
            <ul className="mt-4 divide-y divide-[var(--line)]">
              {cards.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-[var(--text)]">{c.front}</p>
                    <p className="mt-0.5 text-xs text-[var(--text-2)]">
                      {c.topic_title ? `${c.topic_title} · ` : ''}
                      {LEVELS[Math.min(5, Math.max(1, c.box)) - 1]}
                    </p>
                  </div>
                  {confirmId === c.id ? (
                    <span className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void remove(c.id)}
                        className="min-h-11 rounded-xl border border-[var(--danger)] px-3 text-sm font-semibold text-[var(--danger-text)]"
                      >
                        Delete
                      </button>
                      <button type="button" onClick={() => setConfirmId('')} className={PLAIN_BUTTON}>
                        Keep
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(c.id)}
                      aria-label={`Delete card: ${c.front}`}
                      className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--danger-text)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
