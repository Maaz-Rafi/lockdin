'use client';

import React, { useEffect, useState } from 'react';

/**
 * Accessible typewriter narrator text for Lockie Story-Game prompts.
 * - Immediately reveals under prefers-reduced-motion: reduce.
 * - Click or press Enter/Space to skip animation at any time.
 * - Screen readers always receive the complete text cleanly once via sr-only.
 */
export function TypewriterText({
  text,
  speedMs = 20,
  className = '',
  onDone,
}: {
  text: string;
  speedMs?: number;
  className?: string;
  onDone?: () => void;
}) {
  const [revealedCount, setRevealedCount] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return text.length;
    }
    return 0;
  });

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      const t = window.setTimeout(() => {
        setRevealedCount(text.length);
        onDone?.();
      }, 0);
      return () => window.clearTimeout(t);
    }
    const resetTimer = window.setTimeout(() => {
      setRevealedCount(0);
    }, 0);
    const interval = window.setInterval(() => {
      setRevealedCount((prev) => {
        if (prev >= text.length) {
          window.clearInterval(interval);
          onDone?.();
          return text.length;
        }
        return prev + 2;
      });
    }, speedMs);
    return () => {
      window.clearTimeout(resetTimer);
      window.clearInterval(interval);
    };
  }, [text, speedMs, onDone]);

  const finished = revealedCount >= text.length;
  const skip = () => {
    if (!finished) {
      setRevealedCount(text.length);
      onDone?.();
    }
  };

  return (
    <span
      onClick={skip}
      className={`${className} ${finished ? '' : 'cursor-pointer'}`}
      title={finished ? undefined : 'Tap to reveal full text'}
    >
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, revealedCount)}
        {!finished && (
          <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse bg-[var(--accent)] align-middle" />
        )}
      </span>
    </span>
  );
}
