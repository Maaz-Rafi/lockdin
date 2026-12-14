'use client';

import React, { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from 'react';
import { Laptop, Moon, Sun } from 'lucide-react';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'lockdin-theme';

export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var s=localStorage.getItem(k);var p=(s==='light'||s==='dark'||s==='system')?s:'system';var r=p==='system'?(window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):p;var d=document.documentElement;d.setAttribute('data-theme',r);d.style.colorScheme=r;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',r==='dark'?'#0B1514':'#FBF6EA');}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();`;

const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (typeof window === 'undefined') return () => { listeners.delete(listener); };
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) emitChange();
  };
  const media = window.matchMedia?.('(prefers-color-scheme: light)');
  window.addEventListener('storage', onStorage);
  media?.addEventListener('change', emitChange);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
    media?.removeEventListener('change', emitChange);
  };
}

function readPreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system';
  } catch {
    return 'system';
  }
}

function resolvePreference(preference: ThemePreference): ResolvedTheme {
  if (preference !== 'system') return preference;
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function applyThemeToDom(resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#0B1514' : '#FBF6EA');
  }
}

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'system',
  resolved: 'dark',
  setPreference: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const preference = useSyncExternalStore<ThemePreference>(subscribe, readPreference, () => 'system');
  const resolved = resolvePreference(preference);

  useEffect(() => {
    applyThemeToDom(resolved);
  }, [resolved]);

  const setPreference = useCallback((next: ThemePreference) => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
    applyThemeToDom(resolvePreference(next));
    emitChange();
  }, []);

  return (
    <ThemeContext.Provider value={{ preference, resolved, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof Laptop }[] = [
  { value: 'system', label: 'System', Icon: Laptop },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { preference, setPreference } = useTheme();
  const isClient = useSyncExternalStore(() => () => {}, () => true, () => false);

  return (
    <div
      role="group"
      aria-label="Theme mode"
      className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface)] p-0.5"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = isClient && preference === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setPreference(value)}
            aria-pressed={active}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            className={`inline-flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
              active
                ? 'bg-[var(--accent-soft)] text-[var(--text)]'
                : 'text-[var(--text-2)] hover:text-[var(--text)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {!compact && <span className="hidden xl:inline">{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
