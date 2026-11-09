'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';

const memory = new Map<string, string>();
const changed = 'lockdin-layout-change';
const subscribe = (notify: () => void) => {
  window.addEventListener('storage', notify);
  window.addEventListener(changed, notify);
  return () => { window.removeEventListener('storage', notify); window.removeEventListener(changed, notify); };
};
const serverSnapshot = () => null;
function read(key: string) {
  if (memory.has(key)) return memory.get(key)!;
  try { return localStorage.getItem(key); } catch { return null; }
}

// React uses the server snapshot during hydration, then reads browser preferences.
// A failed write remains usable in memory without claiming it was persisted.
export function useLayoutPreference<T>(key: string, fallback: T, valid: (value: unknown) => value is T) {
  const snapshot = useCallback(() => read(key), [key]);
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const parse = useCallback((text: string | null): T => {
    try { const value: unknown = JSON.parse(text || 'null'); if (valid(value)) return value; } catch { /* Malformed preferences use defaults. */ }
    return fallback;
  }, [fallback, valid]);
  const value = useMemo(() => parse(raw), [raw, parse]);
  const update = useCallback((next: T | ((previous: T) => T)) => {
    const value = typeof next === 'function' ? (next as (previous: T) => T)(parse(read(key))) : next;
    const text = JSON.stringify(value);
    try {
      localStorage.setItem(key, text);
      if (localStorage.getItem(key) === text) memory.delete(key);
      else memory.set(key, text);
    } catch { memory.set(key, text); }
    window.dispatchEvent(new Event(changed));
  }, [key, parse]);
  return [value, update] as const;
}
