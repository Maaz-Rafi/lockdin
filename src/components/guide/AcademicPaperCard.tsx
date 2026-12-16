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
  children,
}: AcademicPaperCardProps) {
  const [showSolution, setShowSolution] = useState(false);
  const [revealedHints, setRevealedHints] = useState(0);

  const diffMeta = difficulty ? DIFFICULTY_LABELS[difficulty] ?? DIFFICULTY_LABELS.hard : null;
  const hints = Array.isArray(hintLadder) ? hintLadder.filter(Boolean) : [];
  const steps = Array.isArray(workedSolution) ? workedSolution.filter(Boolean) : [];

  return (
    <article
      className="rounded-2xl border border-[#D4CFC2] bg-[#FDFCF8] p-4 sm:p-5 text-[#202B36] shadow-sm space-y-3"
      style={
        {
          colorScheme: 'light',
          '--text': '#202B36',
          '--text-2': '#4A5B6B',
          '--text-3': '#5B6B7A',
          '--line': '#D4CFC2',
          '--surface': '#FDFCF8',
          '--surface-2': '#F3EFE4',
          '--surface-3': '#EAE4D3',
          '--bg': '#FAF8F2',
          '--blue': '#3E5D77',
          '--blue-strong': '#3E5D77',
        } as React.CSSProperties
      }
    >
      {(title || diffMeta || beyondNotes || fromWeb || sourceLabel) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E0D5] pb-2.5">
          <div className="min-w-0">
            {title && (
              <h3 className="font-serif text-sm sm:text-base font-bold text-[#202B36] tracking-tight">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="text-xs text-[#5B6B7A] mt-0.5">{subtitle}</p>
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
                className="inline-flex items-center gap-1 rounded-full border border-[#FF9F1C]/60 bg-[#FFEACC] px-2.5 py-0.5 text-[11px] font-semibold text-[#202B36]"
                title="Includes verified results from web search enabled by your administrator"
              >
                From the web
              </span>
            )}
            {beyondNotes && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-[#6689A6] bg-[#EBF0F4] px-2.5 py-0.5 text-[11px] font-semibold text-[#202B36]"
                title="Supplemented from standard discipline knowledge beyond the extracted course slides"
              >
                <Sparkles className="h-3 w-3 text-[#4F7391]" aria-hidden="true" />
                Beyond your notes
              </span>
            )}
            {sourceLabel && !beyondNotes && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#D4CFC2] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#4F7391]">
                <BookOpen className="h-3 w-3" aria-hidden="true" />
                {sourceLabel}
              </span>
            )}
          </div>
        </header>
      )}

      {/* Printed Academic Body with Serif Typeface & Centered KaTeX Block Equations */}
      <div className="font-serif text-[15px] sm:text-base leading-relaxed text-[#202B36] [&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex-display]:text-center [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[#B7C8D3] [&_th]:bg-[#F4F6F8] [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-[#D4CFC2] [&_td]:px-2.5 [&_td]:py-1.5">
        <GuideMarkdown content={content} />
      </div>

      {children && <div className="pt-1">{children}</div>}

      {/* Progressive Hint Ladder & Worked Solution */}
      {(hints.length > 0 || steps.length > 0) && (
        <footer className="space-y-2 border-t border-[#E5E0D5] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {hints.length > 0 && revealedHints < hints.length && (
              <button
                type="button"
                onClick={() => setRevealedHints((n) => Math.min(hints.length, n + 1))}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#B7C8D3] bg-white px-3 py-1.5 text-xs font-semibold text-[#202B36] hover:border-[#4F7391]"
              >
                <Lightbulb className="h-3.5 w-3.5 text-[#E88A00]" aria-hidden="true" />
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
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#B7C8D3] bg-white px-3 py-1.5 text-xs font-semibold text-[#4F7391] hover:border-[#4F7391]"
              >
                {showSolution ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                <span>{showSolution ? 'Hide worked solution' : 'Worked solution'}</span>
              </button>
            )}
          </div>

          {revealedHints > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[#FF9F1C]/40 bg-[#FFEACC]/55 p-3 text-xs text-[#202B36]">
              {hints.slice(0, revealedHints).map((h, i) => (
                <div key={i} className="leading-relaxed">
                  <strong>Hint {i + 1}:</strong> <GuideMarkdown content={h} />
                </div>
              ))}
            </div>
          )}

          {showSolution && steps.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[#B7C8D3] bg-white p-3.5 text-xs sm:text-sm text-[#202B36]">
              <p className="font-sans text-[11px] font-bold uppercase tracking-wide text-[#4F7391]">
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
