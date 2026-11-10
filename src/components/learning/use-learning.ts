'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Catalog } from '@/lib/learning/types';
export async function learningRequest(url: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Request failed.');
  return value;
}
export function useLearningCatalog() {
  const [data, setData] = useState<Catalog | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      const result = await learningRequest('/api/student/learning');
      setData(result);
      setError('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Content unavailable.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    learningRequest('/api/student/learning', { signal: controller.signal })
      .then((value) => {
        setData(value);
        setError('');
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    const listener = () => void refresh();
    window.addEventListener('focus', listener);
    return () => {
      controller.abort();
      window.removeEventListener('focus', listener);
    };
  }, [refresh]);
  return { data, error, loading, refresh };
}
