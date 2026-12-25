'use client';

import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';

export function ModeSwitch({ compact = false }: { compact?: boolean }) {
  const { effectiveMode, guideEnabled, setPreferredMode } = useStudent();
  const [saving, setSaving] = useState(false);

  if (!guideEnabled) return null;

  const choose = async (next: 'guide' | 'classic') => {
    if (saving || effectiveMode === next) return;
    setSaving(true);
    try {
      await setPreferredMode(next);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="group"
      aria-label="Study mode switch"
      data-testid="guide-classic-switch"
      className={`inline-flex shrink-0 items-center rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5 ${
        compact ? 'min-h-10' : 'min-h-11'
      }`}
    >
      <button
        type="button"
        disabled={saving}
        onClick={() => void choose('guide')}
        aria-pressed={effectiveMode === 'guide'}
        className={`inline-flex min-h-9 items-center gap-1 rounded-full px-1.5 text-xs font-semibold sm:px-2.5 transition-colors whitespace-nowrap ${
          effectiveMode === 'guide'
            ? 'bg-[var(--accent)] text-[var(--on-accent)]'
            : 'text-[var(--text-2)] hover:text-[var(--text)]'
        }`}
      >
        <Sparkles className="hidden h-3.5 w-3.5 shrink-0 sm:block" strokeWidth={1.75} aria-hidden="true" />
        <span>Guide</span>
      </button>
      <button
        type="button"
        disabled={saving}
        onClick={() => void choose('classic')}
        aria-pressed={effectiveMode === 'classic'}
        className={`inline-flex min-h-9 items-center rounded-full px-1.5 text-xs font-semibold sm:px-2.5 transition-colors whitespace-nowrap ${
          effectiveMode === 'classic'
            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
            : 'text-[var(--text-2)] hover:text-[var(--text)]'
        }`}
      >
        <span>Classic</span>
      </button>
    </div>
  );
}
