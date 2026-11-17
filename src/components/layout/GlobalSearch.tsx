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
    return () => { if (node?.open) node.close(); };
  }, [open, pathname]);
  useEffect(() => {
    if (!open || term.length < 2) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void learningRequest(`/api/student/search?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted) { setResults(data.results); setSettledQuery(term); setError(''); setActive(0); } })
        .catch(error => { if (!controller.signal.aborted) { setError(error.message); setSettledQuery(term); setResults([]); } });
    }, 250);
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [open, term]);
  useEffect(() => {
    if (open) document.getElementById(`global-search-result-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);
  function close() {
    dialog.current?.close();
    setOpen(false);
    trigger.current?.focus();
  }

  return <>
    <button ref={trigger} type="button" aria-label="Search tapmi_lockd.in" aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="mx-1 flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-[#333643] bg-[#1D1F26] px-3 text-left text-sm text-[#B4B5C2] transition-colors hover:border-[#515462] hover:bg-[#252831] sm:mx-4 sm:max-w-md sm:flex-1 sm:justify-start">
      <Search size={16} aria-hidden="true" className="shrink-0 text-[#B6F36A]" />
      <span className="hidden flex-1 truncate sm:inline">Search study content</span>
      <kbd className="hidden shrink-0 rounded-md border border-[#424451] px-1.5 py-0.5 text-xs lg:inline">Ctrl K</kbd>
    </button>
    {open && <dialog ref={dialog} onCancel={event => { event.preventDefault(); close(); }} aria-label="Search tapmi_lockd.in"
      className="mx-auto mt-[12dvh] w-[min(94vw,38rem)] overflow-hidden rounded-2xl border border-[#424451] bg-[#1D1F26] text-[#F1F2F4] shadow-xl backdrop:bg-black/70">
      <div className="flex items-center gap-2 border-b border-[#333643] p-3">
        <div className="flex min-w-0 flex-1 items-center gap-3 rounded-xl border bg-[#111218] px-3 focus-within:border-lime!">
          <Search size={18} aria-hidden="true" className="shrink-0 text-[#B6F36A]" />
          <input ref={input} className="h-10 w-full min-w-0 bg-transparent text-base placeholder:text-[#9B9CAA] focus-visible:outline-none!" type="text"
            inputMode="search" placeholder="Search study content…" autoComplete="off"
            aria-label="Search for study content" role="combobox" aria-expanded={visible.length > 0}
            aria-controls="global-search-results" aria-autocomplete="list"
            aria-activedescendant={visible[active] ? `global-search-result-${active}` : undefined}
            value={query} maxLength={100} onChange={event => { setQuery(event.target.value); setSettledQuery(''); setActive(0); }}
            onKeyDown={event => {
              if (!visible.length) return;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setActive(index => (index + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length);
              } else if (event.key === 'Enter' && visible[active]) {
                event.preventDefault(); router.push(visible[active].href); close();
              }
            }} />
        </div>
        <button type="button" aria-label="Close search" onClick={close}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-[#B4B5C2] hover:bg-[#30323C] hover:text-[#F1F2F4]">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="max-h-[65dvh] overflow-auto p-3">
        {!visible.length && <p role={ready && error ? 'alert' : 'status'} className="p-3 text-sm text-[#B4B5C2]">
          {term.length < 2 ? 'Enter at least two characters.' : !ready ? 'Searching…' : error || 'No results found.'}
        </p>}
        <div id="global-search-results" role="listbox" aria-label="Search results">
          {visible.map((result,index) => <div key={result.href}>
            {visible[index - 1]?.group !== result.group && <p className="px-3 pb-1 pt-3 text-xs font-bold text-[#A78BFA]">{result.group}</p>}
            <Link role="option" aria-selected={index === active} id={`global-search-result-${index}`} href={result.href} onClick={close}
              className={`block rounded-lg px-3 py-2 text-sm ${index === active ? 'bg-[#303640]' : 'hover:bg-[#30323C]'}`}>
              {result.title}{result.detail && <span className="ml-2 text-xs text-[#B4B5C2]">{result.detail}</span>}
            </Link>
          </div>)}
        </div>
      </div>
    </dialog>}
  </>;
}
