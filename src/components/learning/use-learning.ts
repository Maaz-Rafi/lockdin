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
export function useLearningCatalog(view?: 'vault') {
  return useLearningRead<Catalog>(view ? '/api/student/learning?view=vault' : '/api/student/learning');
}
export function useDashboardCatalog() {
  return useLearningRead<Pick<Catalog, 'semesters' | 'semesterSubjects' | 'subjects' | 'chapters' | 'topics' | 'progress'>>('/api/student/learning?view=dashboard');
}
function useLearningRead<T>(url: string) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      const result = await learningRequest(url);
      setData(result);
      setError('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Content unavailable.');
    } finally {
      setLoading(false);
    }
  }, [url]);
  useEffect(() => {
    const controller = new AbortController();
    learningRequest(url, { signal: controller.signal })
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
  }, [refresh, url]);
  return { data, error, loading, refresh };
}
