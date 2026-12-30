'use client';

import { useEffect } from 'react';
import { prefetchLearning } from '@/components/learning/use-learning';
import { hubFetch } from '@/components/hub/ui';
import { readKept } from '@/lib/client-cache';

/** What a page asks for first. It is on its way as soon as the pointer or finger reaches the link. */
const FIRST: Record<string, () => Promise<unknown>> = {
  '/dashboard': () => prefetchLearning('/api/student/learning?view=dashboard'),
  '/subjects': () => prefetchLearning('/api/student/learning'),
  '/vault': () => prefetchLearning('/api/student/learning?view=vault'),
  '/ai-tutor': () => readKept('tutor-catalog', 5000, () => hubFetch('/api/guide/tutor')),
};

export function WarmLinks() {
  useEffect(() => {
    let last = '';
    const warm = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      const href = link?.getAttribute('href') ?? '';
      if (href === last) return;
      last = href;
      if (href !== location.pathname) void FIRST[href]?.().catch(() => {});
    };
    const quiet = { passive: true } as const;
    document.addEventListener('pointerover', warm, quiet);
    document.addEventListener('touchstart', warm, quiet);
    document.addEventListener('focusin', warm);
    return () => {
      document.removeEventListener('pointerover', warm);
      document.removeEventListener('touchstart', warm);
      document.removeEventListener('focusin', warm);
    };
  }, []);
  return null;
}
