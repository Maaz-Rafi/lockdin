'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import { Moon, Sun } from 'lucide-react';

export type ThemePreference = 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'lockdin-theme';

export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_STORAGE_KEY}';var s=localStorage.getItem(k);if(s==='system'){localStorage.removeItem(k);s=null;}var r=(s==='light'||s==='dark')?s:(window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');var d=document.documentElement;d.setAttribute('data-theme',r);d.style.colorScheme=r;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',r==='dark'?'#151D25':'#F4F6F8');}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();`;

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

export function normalizeStoredTheme(raw: string | null | undefined): ThemePreference | null {
  if (raw === 'light' || raw === 'dark') return raw;
  return null;
}

function readManualPreference(): ThemePreference | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'system') {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
      return null;
    }
    return normalizeStoredTheme(raw);
  } catch {
    return null;
  }
}

function resolveEffectiveTheme(): ResolvedTheme {
  const manual = readManualPreference();
  if (manual) return manual;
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
    meta.setAttribute('content', resolved === 'dark' ? '#151D25' : '#F4F6F8');
  }
}

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  isManual: boolean;
  setPreference: (next: ThemePreference) => void;
  adoptProfilePreference: (profileTheme: string | null | undefined) => void;
  registerProfileSync: (syncFn: ((next: ThemePreference) => void) | null) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'dark',
  resolved: 'dark',
  isManual: false,
  setPreference: () => {},
  adoptProfilePreference: () => {},
  registerProfileSync: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const manual = useSyncExternalStore<ThemePreference | null>(
    subscribe,
    readManualPreference,
    () => null,
  );
  const resolved = useSyncExternalStore<ResolvedTheme>(
    subscribe,
    resolveEffectiveTheme,
    () => 'dark',
  );
  const syncRef = useRef<((next: ThemePreference) => void) | null>(null);

  useEffect(() => {
    applyThemeToDom(resolved);
  }, [resolved]);

  const setPreference = useCallback((next: ThemePreference) => {
    const valid = normalizeStoredTheme(next);
    if (!valid) return;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, valid);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
    applyThemeToDom(valid);
    emitChange();
    syncRef.current?.(valid);
  }, []);

  const adoptProfilePreference = useCallback((profileTheme: string | null | undefined) => {
    const valid = normalizeStoredTheme(profileTheme);
    if (!valid) return;
    if (readManualPreference() !== null) return;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, valid);
    } catch {
      // Ignore storage errors cleanly.
    }
    applyThemeToDom(valid);
    emitChange();
  }, []);

  const registerProfileSync = useCallback((syncFn: ((next: ThemePreference) => void) | null) => {
    syncRef.current = syncFn;
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        preference: resolved,
        resolved,
        isManual: manual !== null,
        setPreference,
        adoptProfilePreference,
        registerProfileSync,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

const OPTIONS: { value: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { resolved, setPreference } = useTheme();
  const isClient = useSyncExternalStore(() => () => {}, () => true, () => false);

  return (
    <div
      role="group"
      aria-label="Theme mode"
      className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface)] p-0.5"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = isClient && resolved === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setPreference(value)}
            aria-pressed={active}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            className={`${compact && (isClient ? active : value === 'light') ? 'hidden sm:inline-flex' : 'inline-flex'} min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
              active
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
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
