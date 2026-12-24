'use client';

import React, { useState } from 'react';
import { BookmarkCheck, BookmarkPlus, ExternalLink, Play, RotateCcw } from 'lucide-react';
import { GuideMarkdown } from './GuideMarkdown';

export type RunAction = (action: string, payload?: Record<string, unknown>) => void;

type CardData = Record<string, unknown>;

const PANEL = 'rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4';
export const ORANGE_BUTTON =
  'motion-press inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50';
export const PLAIN_BUTTON =
  'motion-press inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--text)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50';

/** One small piece of a lesson, with dots showing how much is left. */
export function BiteCard({ title, subtitle, body, badge, data }: { title: string; subtitle?: string; body: string; badge?: string; data?: CardData }) {
  const total = Number(data?.biteTotal) || 0;
  const index = Number(data?.biteIndex) || 0;
  return (
    <article className={`${PANEL} motion-enter border-l-4 border-l-[var(--accent)]`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold text-[var(--text)]">{title}</h3>
        {badge && (
          <span className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-text)]">
            {total > 1 && (
              <span className="flex gap-1" aria-hidden="true">
                {Array.from({ length: total }, (_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full ${i <= index ? 'w-4 bg-[var(--accent)]' : 'w-1.5 bg-[var(--line)]'}`}
                  />
                ))}
              </span>
            )}
            {badge}
          </span>
        )}
      </header>
      {subtitle && subtitle !== title && <p className="mt-0.5 text-xs text-[var(--text-2)]">{subtitle}</p>}
      <div className="mt-2 text-[15px] leading-relaxed text-[var(--text)]">
        <GuideMarkdown content={body} />
      </div>
    </article>
  );
}

/** A no-marks question right after a bite. */
export function QuickCheckCard({ title, question, data, active, onRun }: { title: string; question: string; data: CardData; active: boolean; onRun: RunAction }) {
  const [picked, setPicked] = useState<number | null>(null);
  const options = Array.isArray(data.options) ? (data.options as string[]) : [];
  return (
    <section className="rounded-2xl border border-[var(--accent)] bg-[var(--accent-soft)] p-4 text-[var(--amber-soft-text)]">
      <p className="text-xs font-bold">{title}</p>
      <div className="mt-1.5 text-[15px] font-semibold">
        <GuideMarkdown content={question} />
      </div>
      <div className="mt-3 grid gap-2">
        {options.map((option, i) => (
          <button
            key={i}
            type="button"
            disabled={!active}
            aria-pressed={picked === i}
            onClick={() => {
              setPicked(i);
              onRun('bite_answer', { choice: i, biteIndex: data.biteIndex });
            }}
            className={`motion-press flex min-h-11 items-center gap-3 rounded-xl border px-3.5 py-2 text-left text-sm text-[var(--text)] disabled:cursor-not-allowed ${
              picked === i
                ? 'border-[var(--accent)] bg-[var(--surface)] font-semibold'
                : 'border-[var(--border)] bg-[var(--surface)] enabled:hover:border-[var(--accent)] disabled:opacity-60'
            }`}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)]">
              {String.fromCharCode(65 + i)}
            </span>
            <span className="min-w-0 flex-1">
              <GuideMarkdown content={option} />
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

const RATINGS = [
  { id: 'got_it', emoji: '😎', label: 'Got it' },
  { id: 'shaky', emoji: '🤔', label: 'Shaky' },
  { id: 'no_clue', emoji: '💀', label: 'No clue' },
] as const;

/** "Know a bit": every topic is listed first, and the student marks how each one feels. */
export function TopicRatingCard({ title, body, data, active, onRun }: { title: string; body?: string; data: CardData; active: boolean; onRun: RunAction }) {
  const items = Array.isArray(data.items) ? (data.items as Array<{ id: string; title: string }>) : [];
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const rated = items.filter((i) => ratings[i.id]).length;
  const weak = items.filter((i) => ratings[i.id] !== 'got_it').length;
  return (
    <section className={PANEL}>
      <h3 className="font-display text-base font-bold text-[var(--text)]">{title}</h3>
      {body && <p className="mt-0.5 text-sm text-[var(--text-2)]">{body}</p>}
      <ul className="mt-3 divide-y divide-[var(--border)]">
        {items.map((item, i) => (
          <li key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-semibold text-[var(--text)]">
              {i + 1}. {item.title}
            </span>
            <span role="group" aria-label={`How well do you know ${item.title}?`} className="grid shrink-0 grid-cols-3 gap-1.5">
              {RATINGS.map((r) => {
                const on = ratings[item.id] === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={!active}
                    aria-pressed={on}
                    onClick={() => setRatings((prev) => ({ ...prev, [item.id]: r.id }))}
                    className={`motion-press min-h-11 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold disabled:opacity-60 ${
                      on
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] enabled:hover:border-[var(--accent)]'
                    }`}
                  >
                    <span aria-hidden="true">{r.emoji}</span> {r.label}
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={!active || rated === 0}
        onClick={() => onRun('rate_topics', { ratings })}
        className={`${ORANGE_BUTTON} mt-3 w-full`}
      >
        {rated === 0
          ? 'Rate at least one to start'
          : weak === 0
            ? 'Quiz me then 😤'
            : `Fix ${weak === 1 ? 'this 1 thing' : `these ${weak} things`} with me 🛠️`}
      </button>
      {rated > 0 && rated < items.length && (
        <p className="mt-2 text-center text-xs text-[var(--text-2)]">
          The {items.length - rated} you left blank count as 💀, so I will explain {items.length - rated === 1 ? 'it' : 'them'} too.
        </p>
      )}
    </section>
  );
}

/** Different ways to learn the same thing, for when a topic will not go in. */
export function RescueCard({ title, body, data, active, onRun }: { title: string; body?: string; data: CardData; active: boolean; onRun: RunAction }) {
  const options = Array.isArray(data.options)
    ? (data.options as Array<{ label: string; action: string; payload?: Record<string, unknown> }>)
    : [];
  return (
    <section className="rounded-2xl border border-[var(--accent)] bg-[var(--accent-soft)] p-4">
      <h3 className="font-display text-base font-bold text-[var(--amber-soft-text)]">{title}</h3>
      {body && <GuideMarkdown content={body} className="mt-0.5 text-sm text-[var(--amber-soft-text)]" />}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <button key={o.label} type="button" disabled={!active} onClick={() => onRun(o.action, o.payload)} className={`${PLAIN_BUTTON} justify-start`}>
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}

interface VideoItem {
  title: string;
  url: string;
  embedUrl: string;
  duration: string;
  channel: string;
  why: string;
}

/** The player only loads after a tap, so the chat stays fast and YouTube sees nothing until then. */
function VideoRow({ video }: { video: VideoItem }) {
  const [playing, setPlaying] = useState(false);
  const meta = [video.channel, video.duration].filter(Boolean).join(', ');
  return (
    <li className="space-y-2">
      {playing ? (
        <iframe
          src={video.embedUrl}
          title={video.title}
          allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="aspect-video w-full rounded-xl border-0 bg-black"
        />
      ) : null}
      <div className="flex items-center gap-3">
        {!playing && (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label={`Play ${video.title}`}
            className="motion-press flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
          >
            <Play className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[var(--text)]">{video.title}</p>
          {meta && <p className="text-xs text-[var(--text-2)]">{meta}</p>}
          {video.why && <p className="mt-0.5 text-xs text-[var(--text-2)]">{video.why}</p>}
        </div>
        <a href={video.url} target="_blank" rel="noopener noreferrer" className="shrink-0 p-2 text-[var(--accent-text)]" aria-label={`Open ${video.title} on YouTube`}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </li>
  );
}

export function VideosCard({ title, body, data }: { title: string; body?: string; data: CardData }) {
  const videos = Array.isArray(data.videos) ? (data.videos as VideoItem[]) : [];
  const searchUrl = typeof data.searchUrl === 'string' ? data.searchUrl : '';
  return (
    <section className={PANEL}>
      <h3 className="font-display text-base font-bold text-[var(--text)]">{title}</h3>
      {body && <p className="mt-0.5 text-sm text-[var(--text-2)]">{body}</p>}
      {videos.length > 0 && (
        <ul className="mt-3 space-y-4">
          {videos.map((v) => (
            <VideoRow key={v.url} video={v} />
          ))}
        </ul>
      )}
      {searchUrl && (
        <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={`${videos.length ? PLAIN_BUTTON : ORANGE_BUTTON} mt-3`}>
          {String(data.searchLabel || 'Search YouTube')}
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </a>
      )}
    </section>
  );
}

export function SaveCardsButton({ kind, cards, topicTitle, subjectId, topicId, onSaved }: {
  kind: 'flashcard' | 'trick';
  cards: Array<{ front: string; back: string }>;
  topicTitle?: string;
  subjectId?: string | null;
  topicId?: string | null;
  onSaved?: () => void;
}) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');
  const save = async () => {
    setState('saving');
    setError('');
    try {
      const res = await fetch('/api/guide/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, cards, topicTitle, subjectId, topicId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'That did not save. Try again.');
      setState('saved');
      onSaved?.();
    } catch (err) {
      setState('idle');
      setError(err instanceof Error ? err.message : 'That did not save. Try again.');
    }
  };
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" onClick={() => void save()} disabled={state !== 'idle'} className={PLAIN_BUTTON}>
        {state === 'saved' ? (
          <BookmarkCheck className="h-4 w-4 text-[var(--success-text)]" aria-hidden="true" />
        ) : (
          <BookmarkPlus className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
        )}
        {state === 'saved' ? 'Saved to My cards' : state === 'saving' ? 'Saving…' : 'Save to My cards'}
      </button>
      {error && (
        <span role="alert" className="text-xs text-[var(--danger-text)]">
          {error}
        </span>
      )}
    </span>
  );
}

/** Tap to flip. The answer is only read out by screen readers once it is showing. */
export function FlipCard({ front, back, flipped, onFlip }: { front: string; back: string; flipped: boolean; onFlip: () => void }) {
  return (
    <button
      type="button"
      onClick={onFlip}
      aria-live="polite"
      className={`motion-press flex min-h-44 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 p-5 text-center ${
        flipped
          ? 'border-[var(--accent)] bg-[var(--surface)] text-[var(--text)]'
          : 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--amber-soft-text)]'
      }`}
    >
      <span key={flipped ? 'back' : 'front'} className="motion-enter w-full text-base font-semibold leading-relaxed">
        <GuideMarkdown content={flipped ? back : front} />
      </span>
      <span className="text-xs opacity-80">{flipped ? 'Tap to see the question' : 'Tap to flip'}</span>
    </button>
  );
}

export function FlashcardsCard({ title, data }: { title: string; data: CardData }) {
  const cards = Array.isArray(data.cards) ? (data.cards as Array<{ front: string; back: string }>) : [];
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  if (!cards.length) return null;
  const go = (next: number) => {
    setIndex((next + cards.length) % cards.length);
    setFlipped(false);
  };
  return (
    <section className={PANEL}>
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold text-[var(--text)]">{title}</h3>
        <span className="tabular-nums text-xs font-semibold text-[var(--accent-text)]">
          {index + 1} / {cards.length}
        </span>
      </header>
      <FlipCard front={cards[index].front} back={cards[index].back} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
      <div className="mt-3 flex flex-wrap items-start gap-2">
        <button type="button" onClick={() => go(index + 1)} className={ORANGE_BUTTON}>
          {index + 1 === cards.length ? (
            <>
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Go again
            </>
          ) : (
            'Next card'
          )}
        </button>
        <SaveCardsButton
          kind="flashcard"
          cards={cards}
          topicTitle={typeof data.topicTitle === 'string' ? data.topicTitle : undefined}
          subjectId={typeof data.subjectId === 'string' ? data.subjectId : null}
          topicId={typeof data.topicId === 'string' ? data.topicId : null}
        />
      </div>
    </section>
  );
}

export function TrickCard({ title, body, data }: { title: string; body?: string; data: CardData }) {
  const mnemonic = String(data.mnemonic || '');
  const formulaCue = String(data.formulaCue || '');
  return (
    <section className="rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-4">
      <h3 className="text-sm font-semibold text-[var(--text-2)]">Memory trick: {title}</h3>
      <div className="mt-2 rounded-xl bg-[var(--accent-soft)] p-4 font-display text-lg font-bold text-[var(--amber-soft-text)]">
        <GuideMarkdown content={mnemonic} />
      </div>
      {body && (
        <div className="mt-3 text-sm text-[var(--text)]">
          <GuideMarkdown content={body} />
        </div>
      )}
      {formulaCue && (
        <div className="mt-2 text-sm text-[var(--text-2)]">
          <GuideMarkdown content={formulaCue} />
        </div>
      )}
      <div className="mt-3">
        <SaveCardsButton
          kind="trick"
          cards={[{ front: title, back: [mnemonic, body, formulaCue].filter(Boolean).join('\n\n') }]}
          topicTitle={typeof data.topicTitle === 'string' ? data.topicTitle : undefined}
          subjectId={typeof data.subjectId === 'string' ? data.subjectId : null}
          topicId={typeof data.topicId === 'string' ? data.topicId : null}
        />
      </div>
    </section>
  );
}

/** What just happened to an answer: right or wrong, the right answer, and why. */
export function FeedbackCard({ title, badge, body, data }: { title: string; badge?: string; body?: string; data?: CardData }) {
  const correct = data?.correct === true;
  const steps = Array.isArray(data?.workedSolution) ? (data.workedSolution as string[]).filter(Boolean) : [];
  const right = typeof data?.rightAnswer === 'string' ? data.rightAnswer : '';
  return (
    <section
      className={`rounded-2xl border-l-4 p-4 text-[var(--text)] ${
        correct ? 'border-l-[var(--success)] bg-[var(--success-soft)]' : 'border-l-[var(--danger)] bg-[var(--danger-soft)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold">{title}</h3>
        {badge && <span className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-xs font-semibold">{badge}</span>}
      </div>
      {!correct && right && (
        <div className="mt-2 text-sm">
          <span className="text-[var(--text-2)]">Right answer: </span>
          <strong className="inline-block align-top">
            <GuideMarkdown content={right} />
          </strong>
        </div>
      )}
      {body && (
        <div className="mt-2 text-sm">
          <GuideMarkdown content={body} />
        </div>
      )}
      {steps.length > 0 && (
        <details className="mt-3 text-sm" open={!correct}>
          <summary className="cursor-pointer font-semibold">Step by step</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5">
            {steps.map((step, i) => (
              <li key={i}>
                <GuideMarkdown content={step} />
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

/** The full journey, offered as soon as the exam is picked. */
export function FullPrepCard({ title, body, data, active, onRun }: { title: string; body?: string; data: CardData; active: boolean; onRun: RunAction }) {
  const steps = Array.isArray(data.steps) ? (data.steps as string[]) : [];
  const percent = typeof data.percent === 'number' ? data.percent : null;
  return (
    <section className="rounded-2xl border-2 border-[var(--accent)] bg-[var(--accent-soft)] p-4 text-[var(--amber-soft-text)] sm:p-5">
      <h3 className="font-display text-lg font-bold">{title}</h3>
      {body && <GuideMarkdown content={body} className="mt-1 text-sm" />}
      {percent !== null ? (
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--surface)]" role="img" aria-label={`${percent}% done`}>
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${percent}%` }} />
        </div>
      ) : (
        <ol className="mt-3 space-y-1.5 text-sm">
          {steps.map((step, i) => (
            <li key={step} className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)]">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      )}
      <button type="button" disabled={!active} onClick={() => onRun('full_prep')} className={`${ORANGE_BUTTON} mt-4 w-full`}>
        {String(data.cta || 'Cook me from scratch 🍳')}
      </button>
    </section>
  );
}

interface MarkingData {
  marks: number;
  outOf: number;
  verdict: string;
  gotRight: string[];
  fixes: Array<{ said: string; problem: string; better: string }>;
  missing: string[];
  idealAnswer: string;
  fullMarksPoints: string[];
  examTip: string;
}

function MarkingList({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h4 className="text-sm font-bold">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
        {items.map((item, i) => (
          <li key={i}>
            <GuideMarkdown content={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A marked written answer: the marks, what to fix and how to word it, and an answer worth full marks. */
export function MarkingCard({ title, badge, data, active = false, onRun }: { title: string; badge?: string; data: CardData; active?: boolean; onRun?: RunAction }) {
  const [rewriting, setRewriting] = useState(false);
  const [draft, setDraft] = useState('');
  const m = data.marking as MarkingData;
  const share = m.outOf > 0 ? m.marks / m.outOf : 0;
  const xp = Number(data.xpEarned) || 0;
  return (
    <section className={`${PANEL} space-y-4 text-[var(--text)]`} aria-label={`Marked answer: ${title}`}>
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xl font-bold">
            {title}
            {xp > 0 && <span className="ml-2 text-sm text-[var(--accent-text)]">+{xp} XP</span>}
          </h3>
          {badge && <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--amber-soft-text)]">{badge}</span>}
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--surface-2)]" aria-hidden="true">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.round(share * 100)}%` }} />
        </div>
        {m.verdict && <p className="mt-2 text-sm font-medium">{m.verdict}</p>}
      </header>
      <MarkingList title="What earned marks ✅" items={m.gotRight} />
      {m.fixes.length > 0 && (
        <div>
          <h4 className="text-sm font-bold">Where it went wrong 🔧</h4>
          <ul className="mt-1.5 space-y-2.5">
            {m.fixes.map((fix, i) => (
              <li key={i} className="space-y-1.5 rounded-xl bg-[var(--surface-2)] p-3 text-sm">
                {fix.said && <p className="text-[var(--text-2)]">You wrote: “{fix.said}”</p>}
                {fix.problem && <GuideMarkdown content={fix.problem} />}
                {fix.better && (
                  <div className="font-medium">
                    <span className="text-[var(--accent-text)]">Write it like this: </span>
                    <GuideMarkdown content={fix.better} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <MarkingList title="Marks you left on the table 💸" items={m.missing} />
      {m.idealAnswer ? (
        <details className="text-sm" open={!rewriting && share < 1}>
          <summary className="min-h-6 cursor-pointer font-bold">The full-marks answer 🏆</summary>
          <div className="mt-2 rounded-xl border-l-4 border-l-[var(--accent)] bg-[var(--surface-2)] p-3 leading-relaxed">
            <GuideMarkdown content={m.idealAnswer} />
          </div>
        </details>
      ) : (
        <MarkingList title="A full-marks answer has 🏆" items={m.missing.length === m.fullMarksPoints.length ? [] : m.fullMarksPoints} />
      )}
      {m.examTip && (
        <div className="text-sm text-[var(--text-2)]">
          <GuideMarkdown content={`**Exam tip:** ${m.examTip}`} />
        </div>
      )}
      {active && onRun && share < 1 && !rewriting && (
        <button type="button" onClick={() => setRewriting(true)} className={PLAIN_BUTTON}>
          Let me rewrite it ✍️
        </button>
      )}
      {active && onRun && rewriting && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) onRun('remark_answer', { answer: draft.trim(), questionId: data.questionId });
          }}
        >
          <label className="block text-sm font-bold" htmlFor={`rewrite-${String(data.questionId)}`}>
            Your glow-up version (no copy-paste, I will know 👀)
          </label>
          <textarea
            id={`rewrite-${String(data.questionId)}`}
            rows={5}
            maxLength={4000}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-base text-[var(--text)] focus:border-[var(--accent)] focus:outline-none sm:text-sm"
          />
          <button type="submit" disabled={!draft.trim()} className={ORANGE_BUTTON}>
            Mark it again 🖍️
          </button>
        </form>
      )}
    </section>
  );
}

/** End of a quiz: the score, and one bar per topic when there was more than one. */
export function ResultCard({ title, badge, body, data }: { title: string; badge?: string; body?: string; data?: CardData }) {
  const topics = Array.isArray(data?.topics)
    ? (data.topics as Array<{ title: string; correct: number; total: number; scorePct: number }>)
    : [];
  const pct = Number.isFinite(Number(data?.scorePct)) && data?.scorePct !== undefined ? Math.min(100, Math.max(0, Number(data.scorePct))) : null;
  return (
    <section className={PANEL}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold text-[var(--text)]">{title}</h3>
        {badge && (
          <span className="rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--on-accent)]">{badge}</span>
        )}
      </div>
      {pct !== null && !topics.length && (
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[var(--surface-2)]" aria-hidden="true">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
        </div>
      )}
      {topics.length > 0 && (
        <ul className="mt-3 space-y-2.5">
          {topics.map((t) => (
            <li key={t.title} className="text-sm text-[var(--text)]">
              <div className="flex justify-between gap-3">
                <span>{t.title}</span>
                <span className="tabular-nums font-semibold">
                  {t.correct}/{t.total}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface-2)]" aria-hidden="true">
                <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${t.scorePct}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {body && (
        <div className="mt-3 text-sm text-[var(--text)]">
          <GuideMarkdown content={body} />
        </div>
      )}
    </section>
  );
}
