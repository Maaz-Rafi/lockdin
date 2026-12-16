'use client';

import React from 'react';
import { CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import { Lockie } from '@/components/guide/Lockie';
import { cn } from '@/lib/utils';

/**
 * Kahoot-inspired 4 answer controls ONLY.
 * Colours (#E21B3C, #1368CE, #D89E00, #26890C) and shapes (▲ ◆ ● ■)
 * remain strictly confined to quiz/battle option tiles and answer feedback.
 */
const KAHOOT_TILE_STYLES = [
  {
    key: 'A',
    shape: '▲',
    shapeLabel: 'Triangle',
    badgeClass: 'bg-[#C81E3A] text-white',
    ringClass: 'border-[#C81E3A]/45 hover:border-[#C81E3A]',
    selectedClass: 'border-[#C81E3A] bg-[#C81E3A]/14 ring-2 ring-[#C81E3A]/35',
  },
  {
    key: 'B',
    shape: '◆',
    shapeLabel: 'Diamond',
    badgeClass: 'bg-[#1368CE] text-white',
    ringClass: 'border-[#1368CE]/45 hover:border-[#1368CE]',
    selectedClass: 'border-[#1368CE] bg-[#1368CE]/14 ring-2 ring-[#1368CE]/35',
  },
  {
    key: 'C',
    shape: '●',
    shapeLabel: 'Circle',
    badgeClass: 'bg-[#D89E00] text-[#202B36]',
    ringClass: 'border-[#D89E00]/55 hover:border-[#D89E00]',
    selectedClass: 'border-[#D89E00] bg-[#D89E00]/16 ring-2 ring-[#D89E00]/40',
  },
  {
    key: 'D',
    shape: '■',
    shapeLabel: 'Square',
    badgeClass: 'bg-[#26890C] text-white',
    ringClass: 'border-[#26890C]/45 hover:border-[#26890C]',
    selectedClass: 'border-[#26890C] bg-[#26890C]/14 ring-2 ring-[#26890C]/35',
  },
] as const;

export function KahootChoices({
  options,
  selectedIndex,
  correctIndex,
  revealed,
  disabled,
  onSelect,
  testIdPrefix = 'choice-option',
}: {
  options: string[];
  selectedIndex: number | null;
  correctIndex?: number;
  revealed: boolean;
  disabled?: boolean;
  onSelect: (index: number) => void;
  testIdPrefix?: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-label="Answer options">
      {options.map((option, idx) => {
        const meta = KAHOOT_TILE_STYLES[idx % 4];
        const isSelected = selectedIndex === idx;
        const isCorrect = revealed && correctIndex === idx;
        const isWrongPicked = revealed && isSelected && correctIndex !== undefined && correctIndex !== idx;

        let cardClass = `bg-[var(--bg)] ${meta.ringClass}`;
        if (revealed) {
          if (isCorrect) {
            cardClass =
              'border-[#26890C] bg-[#26890C]/16 ring-2 ring-[#26890C]/40 text-[var(--text)] font-semibold';
          } else if (isWrongPicked) {
            cardClass =
              'border-[#C81E3A] bg-[#C81E3A]/16 ring-2 ring-[#C81E3A]/35 text-[var(--text)]';
          } else {
            cardClass = 'border-[var(--line)] bg-[var(--surface)] opacity-55';
          }
        } else if (isSelected) {
          cardClass = meta.selectedClass;
        }

        return (
          <button
            key={idx}
            type="button"
            data-testid={`${testIdPrefix}-${idx}`}
            aria-pressed={isSelected}
            disabled={disabled || revealed}
            onClick={() => onSelect(idx)}
            className={cn(
              'group flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition-all',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
              'disabled:cursor-default',
              cardClass,
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'grid h-10 w-10 shrink-0 place-items-center rounded-xl text-base font-black shadow-xs transition-transform group-hover:scale-105',
                meta.badgeClass,
              )}
            >
              {meta.shape}
            </span>
            <span className="min-w-0 flex-1 break-words text-sm font-medium leading-snug text-[var(--text)]">
              <span className="sr-only">{meta.key} ({meta.shapeLabel}): </span>
              {option}
            </span>
            {isCorrect && (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[#26890C]" aria-label="Correct option" />
            )}
            {isWrongPicked && (
              <XCircle className="h-5 w-5 shrink-0 text-[#C81E3A]" aria-label="Incorrect option" />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function QuizLockieBanner({
  mood,
  title,
  subtitle,
  hasSmileAsset = false,
}: {
  mood: 'neutral' | 'correct' | 'wrong' | 'celebrating';
  title: string;
  subtitle?: string;
  hasSmileAsset?: boolean;
}) {
  const lockieState =
    mood === 'celebrating'
      ? 'celebrating'
      : mood === 'correct'
        ? 'thumbsup'
        : mood === 'wrong'
          ? 'concerned'
          : 'thinking';

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)]/70 px-4 py-3">
      <div className="shrink-0">
        {hasSmileAsset && (mood === 'correct' || mood === 'celebrating') ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/lockie/lockie-smile.png"
            width={56}
            height={56}
            alt="Lockie smiling"
            className="h-14 w-14 object-contain"
          />
        ) : (
          <Lockie state={lockieState} size={64} />
        )}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--text)]">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span>{title}</span>
        </div>
        {subtitle && <p className="mt-0.5 text-xs text-[var(--text-2)]">{subtitle}</p>}
      </div>
    </div>
  );
}
