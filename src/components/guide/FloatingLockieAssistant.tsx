'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { ExternalLink, RefreshCw, Send, X } from 'lucide-react';
import { Lockie } from '@/components/guide/Lockie';
import { SourcesExpander } from '@/components/guide/SourcesExpander';
import { DocumentViewer } from '@/components/learning/LazyDocumentViewer';
import { hasMathContent } from '@/lib/markdown/math-normalize';

// This button is on every page. What draws an answer (formulas, tables) is only loaded once there is one.
const AcademicPaperCard = dynamic(() => import('@/components/guide/AcademicPaperCard').then((module) => module.AcademicPaperCard), { ssr: false });

interface ActionLink {
  type: 'navigate' | 'open_document' | 'start_guide_session' | 'start_quiz';
  label: string;
  href: string;
  resourceId?: string;
  pageNumber?: number;
}

interface AssistantReply {
  answer: string;
  actions: ActionLink[];
  citations: Array<{ resourceId: string; title: string; label: string; pageNumber?: number | null }>;
  usedBeyondNotes: boolean;
  usedWebSearch?: boolean;
  followUpChips?: Array<{ label: string; prompt: string }>;
}

/** Any button on the site can open this chat with `openLockie()`. */
const OPEN_EVENT = 'lockdin:open-lockie';
export const openLockie = () => window.dispatchEvent(new Event(OPEN_EVENT));

const TOOLTIP_STORAGE_KEY = 'lockdin.assistant-tip.v1';

const DEFAULT_CHIPS: Array<{ label: string; prompt: string }> = [
  { label: 'Complete notes on this chapter', prompt: 'Give me complete structured notes on my current chapter.' },
  { label: 'What’s my next exam?', prompt: 'What’s my next exam?' },
  { label: 'How is my progress?', prompt: 'How is my progress?' },
  { label: 'Take me to Lockie Session', prompt: 'Take me to Lockie Session' },
];

export function FloatingLockieAssistant() {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [showTooltip, setShowTooltip] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<Array<{ q: string; reply: AssistantReply }>>([]);
  /** The question being answered, with what Lockie has written so far. */
  const [draft, setDraft] = useState<{ q: string; text: string } | null>(null);
  const latest = useRef<HTMLDivElement>(null);
  const [quickChips, setQuickChips] = useState<Array<{ label: string; prompt: string }>>(DEFAULT_CHIPS);
  const [viewerDoc, setViewerDoc] = useState<{ resourceId: string; pageNumber: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    fetch(`/api/guide/assistant?path=${encodeURIComponent(pathname)}`, {
      cache: 'no-store',
      signal: ctrl.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!ctrl.signal.aborted && Array.isArray(data?.quickChips) && data.quickChips.length > 0) {
          setQuickChips(
            data.quickChips.map((c: string | { label: string; prompt?: string }) =>
              typeof c === 'string' ? { label: c, prompt: c } : { label: c.label, prompt: c.prompt || c.label },
            ),
          );
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [open, pathname]);

  // A new question goes to the top of the chat, so its answer is read from its first line.
  const asking = draft !== null;
  useEffect(() => {
    if (asking) latest.current?.scrollIntoView({ block: 'start' });
  }, [asking]);

  const hidden =
    pathname.startsWith('/guide') ||
    pathname.startsWith('/quiz') ||
    pathname.startsWith('/arena/') ||
    pathname.startsWith('/study-companion') ||
    pathname.startsWith('/admin');

  useEffect(() => {
    if (hidden) return;
    try {
      if (window.sessionStorage.getItem(TOOLTIP_STORAGE_KEY) !== 'dismissed') {
        const timer = window.setTimeout(() => setShowTooltip(true), 1200);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Ignore storage failures
    }
  }, [hidden]);

  useEffect(() => {
    if (hidden) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    const onOpen = () => {
      setOpen(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [hidden]);

  if (hidden) return null;

  const dismissTooltip = () => {
    setShowTooltip(false);
    try {
      window.sessionStorage.setItem(TOOLTIP_STORAGE_KEY, 'dismissed');
    } catch {
      // Ignore storage failures
    }
  };

  const ask = async (message: string) => {
    const clean = message.trim();
    if (!clean || busy) return;
    dismissTooltip();
    setBusy(true);
    setError('');
    setInput('');
    setDraft({ q: clean, text: '' });
    try {
      const { askLockie } = await import('./live-reply');
      const reply = (await askLockie(
        '/api/guide/assistant',
        { message: clean, currentPath: pathname, requestId: crypto.randomUUID() },
        'Could not reach Lockie right now.',
        (text) => setDraft({ q: clean, text }),
      )) as AssistantReply;
      setHistory((prev) => [...prev, { q: clean, reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something slipped. Try again.');
      // What they typed is never lost.
      setInput((typed) => typed || clean);
    } finally {
      setDraft(null);
      setBusy(false);
    }
  };

  return (
    <>
      {!open && (
        <div
          className={`fixed bottom-24 right-4 z-40 flex-col items-end gap-2 md:bottom-6 md:right-6 ${
            // On a phone it would sit on top of the community message box.
            pathname.startsWith('/community') ? 'hidden md:flex' : 'flex'
          }`}
        >
          {showTooltip && (
            <div className="hidden max-w-[230px] items-center gap-2 rounded-xl border md:flex border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] shadow-lg">
              <span>Ask Lockie anything or press Ctrl+/</span>
              <button
                type="button"
                aria-label="Dismiss tip"
                onClick={dismissTooltip}
                className="text-[var(--text-2)] hover:text-[var(--text)]"
              >
                <X size={13} />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              dismissTooltip();
              setOpen(true);
            }}
            aria-label="Open Lockie Assistant (Ctrl+/)"
            className="group relative flex h-14 w-14 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] shadow-lg transition hover:border-[var(--accent)] hover:shadow-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          >
            <Lockie state="idle" size={44} />
          </button>
        </div>
      )}

      {open && (
        <section
          aria-label="Lockie Site Assistant"
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl md:inset-x-auto md:bottom-5 md:right-5 md:h-[min(720px,calc(100dvh-6rem))] md:w-[min(480px,calc(100vw-2.5rem))] md:rounded-2xl"
        >
          <header className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Lockie state={busy ? 'thinking' : 'greeting'} size={36} />
              <div>
                <h2 className="text-sm font-bold text-[var(--text)]">Ask Lockie</h2>
                <p className="text-[11px] text-[var(--text-2)]">Campus guide &amp; study helper</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Lockie Assistant"
              className="grid min-h-10 min-w-10 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            >
              <X size={18} />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {history.length === 0 && (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-[var(--text-2)]">
                  Need complete chapter notes, your next exam date, or help understanding a tough concept? Ask me right here:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {quickChips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={busy}
                      onClick={() => void ask(chip.prompt)}
                      className="min-h-9 rounded-full border border-[var(--line)] bg-[var(--surface-2)] px-3 py-1 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {history.map((item, idx) => (
              <div key={idx} className="space-y-2">
                <div className="flex justify-end">
                  <span className="max-w-[85%] rounded-2xl bg-[#4F7391] px-3 py-2 text-xs font-medium text-white shadow-xs">
                    {item.q}
                  </span>
                </div>
                <AcademicPaperCard
                  variant={hasMathContent(item.reply.answer) ? 'paper' : 'bubble'}
                  beyondNotes={item.reply.usedBeyondNotes}
                  fromWeb={item.reply.usedWebSearch}
                  content={item.reply.answer}
                >
                  {item.reply.actions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {item.reply.actions.map((act, ai) => (
                        <button
                          key={ai}
                          type="button"
                          onClick={() => {
                            if (act.type === 'open_document' && act.resourceId) {
                              setViewerDoc({
                                resourceId: act.resourceId,
                                pageNumber: act.pageNumber || 1,
                              });
                            } else {
                              setOpen(false);
                              router.push(act.href);
                            }
                          }}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-3)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                        >
                          <ExternalLink size={12} />
                          {act.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {Array.isArray(item.reply.citations) && item.reply.citations.length > 0 && (
                    <SourcesExpander
                      className="mt-2.5"
                      sources={item.reply.citations.map((c) => ({
                        id: c.resourceId,
                        resourceId: c.resourceId,
                        pageNumber: c.pageNumber,
                        label: c.label || `${c.title}${c.pageNumber ? ` · p.${c.pageNumber}` : ''}`,
                      }))}
                      onOpenSource={(src) => {
                        if (src.resourceId) {
                          setViewerDoc({
                            resourceId: src.resourceId,
                            pageNumber: src.pageNumber || 1,
                          });
                        }
                      }}
                    />
                  )}
                </AcademicPaperCard>
              </div>
            ))}

            {draft && (
              <div ref={latest} className="min-h-[300px] space-y-2">
                <div className="flex justify-end">
                  <span className="max-w-[85%] rounded-2xl bg-[#4F7391] px-3 py-2 text-xs font-medium text-white shadow-xs">
                    {draft.q}
                  </span>
                </div>
                {draft.text && <AcademicPaperCard variant="bubble" content={draft.text} />}
                <div className="flex items-center gap-2 text-xs text-[var(--text-2)]">
                  <RefreshCw size={14} className="animate-spin text-[var(--accent-text)]" />
                  <span>{draft.text ? 'Lockie is still writing...' : 'Lockie is checking your notes & workspace...'}</span>
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-2.5 text-xs text-[var(--danger-text)]">
                {error}
              </p>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
            className="flex items-center gap-2 border-t border-[var(--border)] bg-[var(--surface-2)] p-3"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={busy}
              placeholder="Ask about a topic or feature..."
              className="min-h-10 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send assistant question"
              className="grid min-h-10 min-w-10 place-items-center rounded-xl bg-[var(--accent)] text-[#202B36] disabled:opacity-50"
            >
              <Send size={15} />
            </button>
          </form>
        </section>
      )}

      {viewerDoc && (
        <DocumentViewer
          resourceId={viewerDoc.resourceId}
          initialPage={viewerDoc.pageNumber}
          onClose={() => setViewerDoc(null)}
        />
      )}
    </>
  );
}
