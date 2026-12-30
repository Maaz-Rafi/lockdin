'use client';

import { useEffect, useState } from 'react';
import { keep, peek } from '@/lib/client-cache';

export type AIAvailability = {
  loaded: boolean;
  enabled: boolean;
  code: string;
  message: string | null;
};

export function useAIAvailability(): AIAvailability {
  const [state, setState] = useState<AIAvailability>(() => peek<AIAvailability>('ai-availability') ?? {
    loaded: false,
    enabled: true,
    code: 'AVAILABLE',
    message: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/student/ai-usage', { cache: 'no-store', signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data?.availability || controller.signal.aborted) return;
        const next: AIAvailability = {
          loaded: true,
          enabled: Boolean(data.availability.enabled),
          code: String(data.availability.code ?? 'AVAILABLE'),
          message: typeof data.availability.message === 'string' ? data.availability.message : null,
        };
        keep('ai-availability', next);
        setState(next);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return state;
}
