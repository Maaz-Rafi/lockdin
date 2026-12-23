'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { learningRequest } from '@/components/learning/use-learning';

type Result = { group: string; title: string; detail?: string; href: string };

export function GlobalSearch() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [settledQuery, setSettledQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState('');
  const term = query.trim();
  const ready = settledQuery === term;
  const visible = ready && term.length >= 2 ? results : [];

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
        input.current?.focus();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  useEffect(() => {
    if (!open) return;
    const node = dialog.current;
    node?.showModal();
    input.current?.focus();
    return () => {
      if (node?.open) node.close();
    };
  }, [open, pathname]);

  useEffect(() => {
    if (!open || term.length < 2) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void learningRequest(`/api/student/search?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) {
            setResults(data.results);
            setSettledQuery(term);
            setError('');
            setActive(0);
          }
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            setError(err.message);
            setSettledQuery(term);
            setResults([]);
          }
        });
    }, 250);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [open, term]);

  useEffect(() => {
    if (open) document.getElementById(`global-search-result-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function close() {
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label="Search LOCKD.IN"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="mx-1 flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 text-left text-sm text-[var(--text-2)] transition-colors hover:border-[var(--line-strong)] hover:bg-[var(--surface-3)] sm:mx-3 sm:max-w-md sm:flex-1 sm:justify-start"
      >
        <Search size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--accent)]" />
        <span className="hidden min-w-0 flex-1 truncate sm:inline">Search study content</span>
        <kbd className="hidden shrink-0 rounded-md border border-[var(--line)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-3)] 2xl:inline">
          Ctrl K
        </kbd>
      </button>

      {open && (
        <dialog
          ref={dialog}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          aria-label="Search LOCKD.IN"
          className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-[var(--surface)] text-[var(--text)] md:inset-auto md:mx-auto md:mt-[12dvh] md:h-auto md:max-h-[75dvh] md:w-[min(94vw,38rem)] md:rounded-2xl md:border md:border-[var(--line)] md:shadow-2xl backdrop:bg-black/60"
        >
          <div className="flex items-center gap-2 border-b border-[var(--line)] p-3">
            <div className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 focus-within:border-[var(--accent)]">
              <Search size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--accent)]" />
              <input
                ref={input}
                className="h-11 w-full min-w-0 bg-transparent text-base text-[var(--text)] placeholder:text-[var(--text-3)] focus-visible:outline-none!"
                type="text"
                inputMode="search"
                placeholder="Search study content…"
                autoComplete="off"
                aria-label="Search for study content"
                role="combobox"
                aria-expanded={visible.length > 0}
                aria-controls="global-search-results"
                aria-autocomplete="list"
                aria-activedescendant={visible[active] ? `global-search-result-${active}` : undefined}
                value={query}
                maxLength={100}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSettledQuery('');
                  setActive(0);
                }}
                onKeyDown={(event) => {
                  if (!visible.length) return;
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    setActive((index) => (index + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length);
                  } else if (event.key === 'Enter' && visible[active]) {
                    event.preventDefault();
                    router.push(visible[active].href);
                    close();
                  }
                }}
              />
            </div>
            <button
              type="button"
              aria-label="Close search"
              onClick={close}
              className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
            >
              <X size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <div className="max-h-[calc(100dvh-4.5rem)] md:max-h-[60dvh] overflow-auto p-3">
            {!visible.length && (
              <p role={ready && error ? 'alert' : 'status'} className="p-3 text-sm text-[var(--text-2)]">
                {term.length < 2
                  ? 'Enter at least two characters.'
                  : !ready
                    ? 'Searching…'
                    : error || 'No results found.'}
              </p>
            )}
            <div id="global-search-results" role="listbox" aria-label="Search results">
              {visible.map((result, index) => (
                <div key={result.href}>
                  {visible[index - 1]?.group !== result.group && (
                    <p className="px-3 pb-1 pt-3 text-xs font-semibold text-[var(--accent-text)]">{result.group}</p>
                  )}
                  <Link
                    role="option"
                    aria-selected={index === active}
                    id={`global-search-result-${index}`}
                    href={result.href}
                    onClick={close}
                    className={`flex min-h-11 items-center justify-between rounded-xl px-3 py-2 text-sm transition-colors ${
                      index === active ? 'bg-[var(--accent-soft)] text-[var(--text)]' : 'hover:bg-[var(--surface-3)]'
                    }`}
                  >
                    <span>{result.title}</span>
                    {result.detail && <span className="ml-2 text-xs text-[var(--text-2)]">{result.detail}</span>}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
