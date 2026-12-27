'use client';

import { useEffect, useRef } from 'react';
import { Check, Lock, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Kahoot-inspired answer tiles. Colours and shapes (▲ ◆ ● ■) stay on quiz and battle answers only.
 */
const TILES = [
  { key: 'A', shape: '▲', label: 'Triangle', colour: 'bg-[#C81E3A] text-white' },
  { key: 'B', shape: '◆', label: 'Diamond', colour: 'bg-[#1368CE] text-white' },
  { key: 'C', shape: '●', label: 'Circle', colour: 'bg-[#D89E00] text-[#202B36]' },
  { key: 'D', shape: '■', label: 'Square', colour: 'bg-[#1F7A0A] text-white' },
] as const;

export function KahootChoices({
  options,
  selectedIndex,
  correctIndex,
  revealed,
  disabled,
  locked = false,
  onSelect,
  testIdPrefix = 'choice-option',
}: {
  options: string[];
  selectedIndex: number | null;
  correctIndex?: number;
  revealed: boolean;
  disabled?: boolean;
  /** The answer is handed in and only the result is missing. */
  locked?: boolean;
  onSelect: (index: number) => void;
  testIdPrefix?: string;
}) {
  const pick = useRef(onSelect);
  useEffect(() => { pick.current = onSelect; });
  const open = !disabled && !revealed;
  const count = options.length;
  // Keys 1 to 4 answer too, unless the student is typing somewhere.
  useEffect(() => {
    if (!open) return;
    const press = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable], [role=dialog]')) return;
      const index = Number(event.key) - 1;
      if (Number.isInteger(index) && index >= 0 && index < count) pick.current(index);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [open, count]);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4" role="group" aria-label="Answer options">
      {options.map((option, idx) => {
        const tile = TILES[idx % 4];
        const isSelected = selectedIndex === idx;
        const isCorrect = revealed && correctIndex === idx;
        const isWrongPicked = revealed && isSelected && correctIndex !== undefined && correctIndex !== idx;
        const look = !revealed
          ? cn(tile.colour, locked && !isSelected && 'opacity-60')
          : isCorrect
            ? 'bg-[#1F7A0A] text-white'
            : isWrongPicked
              ? 'bg-[#C81E3A] text-white'
              : 'bg-[var(--surface-2)] text-[var(--text-2)]';
        return (
          <button
            key={idx}
            type="button"
            data-testid={`${testIdPrefix}-${idx}`}
            aria-pressed={isSelected}
            disabled={disabled || revealed}
            onClick={() => onSelect(idx)}
            className={cn(
              'flex min-h-[76px] w-full items-center gap-4 rounded-[20px] px-5 py-4 text-left transition-[transform,opacity,background-color] sm:min-h-[112px] sm:gap-5 sm:px-7',
              'enabled:hover:-translate-y-0.5 enabled:active:scale-[0.985] motion-reduce:transform-none disabled:!opacity-100',
              look,
              locked && !isSelected && !revealed && 'disabled:!opacity-60',
              isSelected && 'outline outline-4 outline-offset-[3px] outline-[var(--text)]',
            )}
          >
            <span aria-hidden="true" className="w-7 shrink-0 text-center text-2xl leading-none sm:w-9 sm:text-[34px]">{tile.shape}</span>
            <span className="min-w-0 flex-1 break-words text-[17px] font-semibold leading-snug sm:text-xl">
              <span className="sr-only">{tile.key} ({tile.label}): </span>
              {option}
            </span>
            {isCorrect && <Check className="h-7 w-7 shrink-0" strokeWidth={3} aria-label="Correct option" />}
            {isWrongPicked && <X className="h-7 w-7 shrink-0" strokeWidth={3} aria-label="Incorrect option" />}
            {locked && isSelected && !revealed && <Lock className="h-6 w-6 shrink-0" strokeWidth={2.6} aria-label="Locked in" />}
          </button>
        );
      })}
    </div>
  );
}
