'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, RefreshCw, Sparkles, X } from 'lucide-react';
import { Lockie } from '@/components/guide/Lockie';
import { EXPLAIN_MODES, EXPLAIN_MODE_META } from '@/lib/guide/explain.mjs';
import { learningRequest } from '@/components/learning/use-learning';

type ExplainMode = 'eli5' | 'exam_answer' | 'tapmi_case';

type ExplainResponse = {
  id: string | null;
  resourceId: string;
  resourceTitle: string;
  pageNumber: number;
  mode: ExplainMode;
  status: 'approved' | 'draft' | 'rejected' | 'insufficient_text';
  isShared: boolean;
  adminPinned: boolean;
  cached: boolean;
  readable: boolean;
  content: string;
  citations: Array<{ title: string; page: number | null; citation?: string }>;
  entitlement?: {
    allowed: boolean;
    reason?: string;
    remainingCredits?: number | null;
    tier?: string;
  };
};

export function ExplainSlidePanel({
  resourceId,
  pageNumber,
  open,
  onClose,
}: {
  resourceId: string;
  pageNumber: number;
  open: boolean;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<ExplainMode>('eli5');
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [upgradePrompt, setUpgradePrompt] = useState('');
  const [data, setData] = useState<ExplainResponse | null>(null);
  const cacheRef = useRef(new Map<string, ExplainResponse>());

  const cacheKey = `${resourceId}:${pageNumber}:${mode}`;

  useEffect(() => {
    if (!open) return;
    const hit = cacheRef.current.get(cacheKey);
    if (hit) {
      setData(hit);
      setError('');
      setUpgradePrompt('');
      return;
    }

    const controller = new AbortController();
    setData(null);
    setError('');
    setUpgradePrompt('');
    setLoading(true);

    void learningRequest(
      `/api/guide/resources/${encodeURIComponent(resourceId)}/explain?page=${pageNumber}&mode=${mode}`,
      { signal: controller.signal },
    )
      .then((res: ExplainResponse) => {
        if (controller.signal.aborted) return;
        if (res.content) {
          cacheRef.current.set(cacheKey, res);
        }
        setData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Could not check explanation cache.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [cacheKey, mode, open, pageNumber, resourceId]);

  const handleGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    setError('');
    setUpgradePrompt('');
    try {
      const res: ExplainResponse = await learningRequest(
        `/api/guide/resources/${encodeURIComponent(resourceId)}/explain`,
        {
          method: 'POST',
          body: JSON.stringify({
            page: pageNumber,
            mode,
            requestId: crypto.randomUUID(),
          }),
        },
      );
      if (res.content) {
        cacheRef.current.set(cacheKey, res);
      }
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Explanation unavailable right now.';
      if (msg.toLowerCase().includes('upgrade') || msg.toLowerCase().includes('credit') || msg.toLowerCase().includes('subscription')) {
        setUpgradePrompt(msg);
      } else {
        setError(msg);
      }
    } finally {
      setGenerating(false);
    }
  };

  if (!open) return null;

  const lockieState = generating || loading
    ? 'thinking'
    : error || upgradePrompt || data?.status === 'insufficient_text'
      ? 'concerned'
      : data?.content
        ? 'pointing'
        : 'idle';

  return (
    <aside
      id="doc-viewer-explain-panel"
      aria-label="Lockie slide explanation"
      className="flex max-h-[48dvh] w-full shrink-0 flex-col border-t border-[var(--line)] bg-[var(--surface)] md:max-h-none md:w-80 md:border-l md:border-t-0 lg:w-96"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Lockie state={lockieState} size={44} />
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[var(--text)]">
              Explain slide {pageNumber}
            </h3>
            <p className="text-xs text-[var(--text-2)]">
              Grounded in this page
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close slide explanation"
          className="grid min-h-11 min-w-11 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
        >
          <X size={16} />
        </button>
      </div>

      <div className="border-b border-[var(--line)] p-2.5">
        <div role="group" aria-label="Explanation mode" className="grid grid-cols-3 gap-1.5">
          {EXPLAIN_MODES.map((m) => {
            const meta = EXPLAIN_MODE_META[m as ExplainMode];
            const active = mode === m;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={active}
                disabled={generating}
                onClick={() => setMode(m as ExplainMode)}
                className={`min-h-11 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--blue)] text-[var(--on-accent)]'
                    : 'border border-[var(--line)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                {meta.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      <div
        aria-live="polite"
        className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3"
      >
        {(loading || generating) && (
          <div className="space-y-2 py-2">
            <p className="text-sm text-[var(--text-2)]">
              {generating ? 'Lockie is reading this slide…' : 'Checking saved notes…'}
            </p>
            <div className="h-3 w-4/5 rounded bg-[var(--surface-3)]" />
            <div className="h-3 w-full rounded bg-[var(--surface-3)]" />
            <div className="h-3 w-2/3 rounded bg-[var(--surface-3)]" />
          </div>
        )}

        {!loading && !generating && error && (
          <div role="alert" className="space-y-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void handleGenerate()}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text)]"
            >
              <RefreshCw size={14} />
              Try again
            </button>
          </div>
        )}

        {!loading && !generating && upgradePrompt && (
          <div className="space-y-2.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-sm text-[var(--text)]">
            <p className="font-medium">{upgradePrompt}</p>
            <Link
              href="/premium"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--on-accent)]"
            >
              View LOCKD+ options
            </Link>
          </div>
        )}

        {!loading && !generating && !error && !upgradePrompt && data && data.content && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-2)]">
                {data.status === 'approved' && data.isShared ? 'Approved note' : 'Personal draft'}
              </span>
              {data.cached && (
                <span className="text-xs text-[var(--text-2)]">Cached</span>
              )}
            </div>

            <div className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text)]">
              {data.content}
            </div>

            {data.citations.length > 0 && (
              <div className="border-t border-[var(--line)] pt-2.5 text-xs text-[var(--text-2)]">
                <p className="font-medium text-[var(--text)]">Source</p>
                {data.citations.map((c, idx) => (
                  <p key={idx} className="mt-0.5 flex items-center gap-1.5">
                    <BookOpen size={12} className="shrink-0" />
                    <span>{c.citation || `${c.title}${c.page ? ` · page ${c.page}` : ''}`}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {!loading && !generating && !error && !upgradePrompt && (!data || (!data.content && data.readable)) && (
          <div className="space-y-3 py-2">
            <p className="text-sm text-[var(--text-2)]">
              {EXPLAIN_MODE_META[mode].description}
            </p>
            {data?.entitlement?.remainingCredits != null && (
              <p className="text-xs text-[var(--text-2)]">
                Free trial credits remaining: {data.entitlement.remainingCredits}
              </p>
            )}
            <button
              type="button"
              onClick={() => void handleGenerate()}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--on-accent)] hover:opacity-95"
            >
              <Sparkles size={15} />
              Explain this slide ({EXPLAIN_MODE_META[mode].label})
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
