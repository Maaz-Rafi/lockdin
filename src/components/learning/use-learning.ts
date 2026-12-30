'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Catalog, DashboardExtras } from '@/lib/learning/types';

const CACHE_TTL_MS = 30_000;
const FOCUS_COOLDOWN_MS = 20_000;
const catalogCache = new Map<string, { data: unknown; fetchedAt: number }>();
const inflightReads = new Map<string, Promise<unknown>>();

export function invalidateLearningCache(prefix?: string) {
  for (const key of catalogCache.keys()) {
    if (!prefix || key.startsWith(prefix)) catalogCache.delete(key);
  }
}

export async function learningRequest(url: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Request failed.');
  if (options.method && options.method.toUpperCase() !== 'GET') {
    invalidateLearningCache();
  }
  return value;
}

function fetchDeduped(url: string, force = false): Promise<unknown> {
  if (!force) {
    const existing = inflightReads.get(url);
    if (existing) return existing;
  }
  const request = learningRequest(url).then((value) => {
    catalogCache.set(url, { data: value, fetchedAt: Date.now() });
    return value;
  }).finally(() => {
    if (inflightReads.get(url) === request) inflightReads.delete(url);
  });
  inflightReads.set(url, request);
  return request;
}

/** Starts a read before the page that needs it opens, unless there is a fresh one. */
export async function prefetchLearning(url: string) {
  const last = catalogCache.get(url);
  if (!last || Date.now() - last.fetchedAt >= CACHE_TTL_MS) await fetchDeduped(url);
}

export function useLearningCatalog(view?: 'vault', viewingSemesterId?: string | null) {
  const params = new URLSearchParams();
  if (view) params.set('view', view);
  if (viewingSemesterId) params.set('viewingSemesterId', viewingSemesterId);
  const qs = params.toString();
  return useLearningRead<Catalog>(qs ? `/api/student/learning?${qs}` : '/api/student/learning');
}
export function useDashboardCatalog(viewingSemesterId?: string | null) {
  const params = new URLSearchParams({ view: 'dashboard' });
  if (viewingSemesterId) params.set('viewingSemesterId', viewingSemesterId);
  return useLearningRead<
    Pick<
      Catalog,
      'semesters' | 'semesterSubjects' | 'subjects' | 'chapters' | 'topics' | 'progress' | 'chapterProgress' | 'effectiveSemester'
    > &
      Partial<DashboardExtras>
  >(`/api/student/learning?${params.toString()}`);
}
function useLearningRead<T>(url: string) {
  const cached = catalogCache.get(url);
  const [state, setState] = useState<{ url: string; data: T | null; error: string; loading: boolean }>(() => ({
    url,
    data: cached ? (cached.data as T) : null,
    error: '',
    loading: !cached,
  }));
  const refresh = useCallback(async (force = true) => {
    try {
      const result = (await fetchDeduped(url, force)) as T;
      setState({ url, data: result, error: '', loading: false });
    } catch (error) {
      setState((prev) => ({
        url,
        data: prev.url === url ? prev.data : (catalogCache.get(url)?.data as T) ?? null,
        error: error instanceof Error ? error.message : 'Content unavailable.',
        loading: false,
      }));
    }
  }, [url]);
  useEffect(() => {
    let active = true;
    const entry = catalogCache.get(url);
    const isFresh = Boolean(entry && Date.now() - entry.fetchedAt < CACHE_TTL_MS);
    // An answer can also have arrived between drawing the page and this moment. It has to be shown then too.
    void (isFresh ? Promise.resolve(entry?.data) : fetchDeduped(url))
      .then((value) => {
        if (active) setState((prev) => (prev.url === url && prev.data === value ? prev : { url, data: value as T, error: '', loading: false }));
      })
      .catch((error) => {
        if (!active) return;
        setState({
          url,
          data: (catalogCache.get(url)?.data as T) ?? null,
          error: error instanceof Error ? error.message : 'Content unavailable.',
          loading: false,
        });
      });
    const listener = () => {
      const current = catalogCache.get(url);
      if (current && Date.now() - current.fetchedAt < FOCUS_COOLDOWN_MS) return;
      void refresh(false);
    };
    window.addEventListener('focus', listener);
    const onProgressChanged = () => {
      invalidateLearningCache();
      void refresh(true);
    };
    window.addEventListener('chapter-progress-saved', onProgressChanged);
    window.addEventListener('lockdin-progress-updated', onProgressChanged);
    return () => {
      active = false;
      window.removeEventListener('focus', listener);
      window.removeEventListener('chapter-progress-saved', onProgressChanged);
      window.removeEventListener('lockdin-progress-updated', onProgressChanged);
    };
  }, [refresh, url]);
  const resolvedData = state.url === url ? state.data : ((catalogCache.get(url)?.data as T) ?? null);
  const resolvedLoading = resolvedData ? false : state.url === url ? state.loading : true;
  const resolvedError = state.url === url ? state.error : '';
  return { data: resolvedData, error: resolvedError, loading: resolvedLoading, refresh };
}
