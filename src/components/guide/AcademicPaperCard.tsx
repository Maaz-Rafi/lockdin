'use client';

import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Lightbulb, Sparkles } from 'lucide-react';
import { GuideMarkdown } from './GuideMarkdown';

export interface AcademicPaperCardProps {
  title?: string;
  subtitle?: string;
  difficulty?: string;
  beyondNotes?: boolean;
  fromWeb?: boolean;
  sourceLabel?: string;
  content: string;
  workedSolution?: string[];
  hintLadder?: string[];
  variant?: 'paper' | 'bubble';
  children?: React.ReactNode;
}

const DIFFICULTY_LABELS: Record<string, { label: string; badgeClass: string }> = {
  easy: { label: 'Warm-up', badgeClass: 'bg-[#EBF0F4] text-[#202B36] border-[#B7C8D3]' },
  medium: { label: 'Medium', badgeClass: 'bg-[#E7EEF4] text-[#202B36] border-[#6689A6]' },
  hard: { label: 'Hard', badgeClass: 'bg-[#FFEACC] text-[#202B36] border-[#FF9F1C]' },
  exam_killer: { label: 'Exam Killer', badgeClass: 'bg-[#FADBD8] text-[#78281F] border-[#E5484D]' },
};

export function AcademicPaperCard({
  title,
  subtitle,
  difficulty,
  beyondNotes = false,
  fromWeb = false,
  sourceLabel,
  content,
  workedSolution,
  hintLadder,
  variant = 'paper',
  children,
}: AcademicPaperCardProps) {
  const [showSolution, setShowSolution] = useState(false);
  const [revealedHints, setRevealedHints] = useState(0);

  const diffMeta = difficulty ? DIFFICULTY_LABELS[difficulty] ?? DIFFICULTY_LABELS.hard : null;
  const hints = Array.isArray(hintLadder) ? hintLadder.filter(Boolean) : [];
  const steps = Array.isArray(workedSolution) ? workedSolution.filter(Boolean) : [];
  const isBubble = variant === 'bubble';

  return (
    <article
      className={
        isBubble
          ? 'rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3.5 sm:p-4 text-[var(--text)] shadow-xs space-y-2.5'
          : 'rounded-2xl border border-[#D4CFC2] bg-[#FDFCF8] p-4 sm:p-5 text-[#202B36] shadow-sm space-y-3'
      }
      style={
        isBubble
          ? undefined
          : ({
              colorScheme: 'light',
              '--text': '#202B36',
              '--text-2': '#4A5B6B',
              '--text-3': '#5B6B7A',
              '--line': '#D4CFC2',
              '--line-strong': '#7A8D9E',
              '--surface': '#FDFCF8',
              '--surface-2': '#F3EFE4',
              '--surface-3': '#EAE4D3',
              '--bg': '#FAF8F2',
              '--blue': '#3E5D77',
              '--blue-strong': '#3E5D77',
              '--blue-on-surface': '#3E5D77',
              '--accent': '#FF9F1C',
              '--accent-hover': '#E88A00',
              '--on-accent': '#202B36',
            } as React.CSSProperties)
      }
    >
      {(title || diffMeta || beyondNotes || fromWeb || sourceLabel) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
          <div className="min-w-0">
            {title && (
              <h3 className="font-serif text-sm sm:text-base font-bold text-[var(--text)] tracking-tight">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-[var(--text-2)] mt-0.5">{subtitle}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {diffMeta && (
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${diffMeta.badgeClass}`}
              >
                {diffMeta.label}
              </span>
            )}
            {fromWeb && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/60 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text)]"
                title="Includes verified results from web search enabled by your administrator"
              >
                From the web
              </span>
            )}
            {beyondNotes && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-[var(--blue)] bg-[var(--blue-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text)]"
                title="Supplemented from standard discipline knowledge beyond the extracted course slides"
              >
                <Sparkles className="h-3 w-3 text-[var(--blue-on-surface)]" aria-hidden="true" />
                Beyond your notes
              </span>
            )}
            {sourceLabel && !beyondNotes && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--blue-on-surface)]">
                <BookOpen className="h-3 w-3" aria-hidden="true" />
                {sourceLabel}
              </span>
            )}
          </div>
        </header>
      )}

      {/* Body: serif printed paper for math/formal content, sans bubble for conversational replies */}
      <div
        className={`${
          isBubble ? 'text-sm' : 'font-serif text-[15px] sm:text-base'
        } leading-relaxed text-[var(--text)] [&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex-display]:text-center [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[var(--line-strong)] [&_th]:bg-[var(--surface-2)] [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-[var(--line)] [&_td]:px-2.5 [&_td]:py-1.5`}
      >
        <GuideMarkdown content={content} />
      </div>

      {children && <div className="pt-1">{children}</div>}

      {/* Progressive Hint Ladder & Worked Solution */}
      {(hints.length > 0 || steps.length > 0) && (
        <footer className="space-y-2 border-t border-[var(--line)] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {hints.length > 0 && revealedHints < hints.length && (
              <button
                type="button"
                onClick={() => setRevealedHints((n) => Math.min(hints.length, n + 1))}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--blue-on-surface)]"
              >
                <Lightbulb className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>
                  {revealedHints === 0 ? 'Show Hint 1' : `Show Hint ${revealedHints + 1} of ${hints.length}`}
                </span>
              </button>
            )}

            {steps.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSolution((s) => !s)}
                aria-expanded={showSolution}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--blue-on-surface)] hover:border-[var(--blue-on-surface)]"
              >
                {showSolution ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                <span>{showSolution ? 'Hide worked solution' : 'Worked solution'}</span>
              </button>
            )}
          </div>

          {revealedHints > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-xs text-[var(--text)]">
              {hints.slice(0, revealedHints).map((h, i) => (
                <div key={i} className="leading-relaxed">
                  <strong>Hint {i + 1}:</strong> <GuideMarkdown content={h} />
                </div>
              ))}
            </div>
          )}

          {showSolution && steps.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] p-3.5 text-xs sm:text-sm text-[var(--text)]">
              <p className="font-sans text-[11px] font-bold uppercase tracking-wide text-[var(--blue-on-surface)]">
                Worked Solution
              </p>
              <ol className="list-decimal pl-5 space-y-1.5 font-serif">
                {steps.map((step, i) => (
                  <li key={i} className="leading-relaxed">
                    <GuideMarkdown content={step} />
                  </li>
                ))}
              </ol>
            </div>
          )}
        </footer>
      )}
    </article>
  );
}
