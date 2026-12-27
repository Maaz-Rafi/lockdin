'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, RefreshCw, Send, Sparkles, X } from 'lucide-react';
import { Lockie } from '@/components/guide/Lockie';
import { GuideMarkdown } from '@/components/guide/GuideMarkdown';
import { AcademicPaperCard } from '@/components/guide/AcademicPaperCard';
import { SlideExplanation } from '@/components/guide/SlideExplanation';
import { SourcesExpander } from '@/components/guide/SourcesExpander';
import { learningRequest } from '@/components/learning/use-learning';
import { hasMathContent } from '@/lib/markdown/math-normalize';

interface FullDocSections {
  walkthrough: Array<{ pageNumber: number; title: string; summary: string; keyConcept?: string }>;
  keyTerms: Array<{ term: string; definition: string; pageNumber?: number | null }>;
  formulas: Array<{ name: string; expression: string; note?: string; pageNumber?: number | null }>;
  workedExamples: Array<{ title: string; steps: string[]; answer?: string; pageNumber?: number | null }>;
  examFocus: string[];
  practiceQuestions: Array<{ question: string; answer: string; pageNumber?: number | null }>;
  beyondNotes: string[];
}

type DocExplainResponse = {
  id: string | null;
  resourceId: string;
  resourceTitle: string;
  fileKind: string;
  pageCount: number;
  processedPages?: number;
  totalPages?: number;
  status: 'queued' | 'processing' | 'approved' | 'draft' | 'rejected' | 'failed' | 'insufficient_text';
  errorMessage?: string | null;
  isShared: boolean;
  adminPinned: boolean;
  cached: boolean;
  readable: boolean;
  overview: string;
  sections: FullDocSections;
  citations: Array<{ title: string; page: number | null; citation?: string }>;
  entitlement?: {
    allowed: boolean;
    reason?: string;
    remainingCredits?: number | null;
    tier?: string;
  };
  followUpAnswer?: string;
};

type SectionTab = 'overview' | 'walkthrough' | 'terms' | 'examples' | 'practice';

export function ExplainSlidePanel({
  resourceId,
  pageNumber,
  kindLabel,
  open,
  asked,
  onClose,
  onJumpToPage,
}: {
  resourceId: string;
  pageNumber: number;
  kindLabel?: string;
  open: boolean;
  /** The page the student pressed "Explain this slide" on. */
  asked: { page: number; id: string } | null;
  onClose: () => void;
  onJumpToPage?: (page: number) => void;
}) {
  const [wholeFor, setWholeFor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [upgradePrompt, setUpgradePrompt] = useState('');
  const [data, setData] = useState<DocExplainResponse | null>(null);
  const [activeTab, setActiveTab] = useState<SectionTab>('overview');
  const [followUpInput, setFollowUpInput] = useState('');
  const [followUps, setFollowUps] = useState<Array<{ q: string; a: string }>>([]);
  const cacheRef = useRef(new Map<string, DocExplainResponse>());

  const isPpt = (kindLabel || data?.fileKind || '').toLowerCase().includes('ppt');
  const noun = isPpt ? 'PPT' : 'document';
  const word = isPpt ? 'slide' : 'page';
  // Pressing "Explain this slide" again always comes back to the slide.
  const whole = wholeFor !== null && wholeFor === (asked?.id ?? '');
  const setWhole = (value: boolean) => setWholeFor(value ? asked?.id ?? '' : null);

  useEffect(() => {
    if (!open || !whole) return;
    const hit = cacheRef.current.get(resourceId);
    if (hit) {
      const t = window.setTimeout(() => {
        setData(hit);
        setError('');
        setUpgradePrompt('');
      }, 0);
      return () => window.clearTimeout(t);
    }

    const controller = new AbortController();
    const startTimer = window.setTimeout(() => {
      setData(null);
      setError('');
      setUpgradePrompt('');
      setLoading(true);
    }, 0);

    void learningRequest(
      `/api/guide/resources/${encodeURIComponent(resourceId)}/explain?scope=full_doc`,
      { signal: controller.signal },
    )
      .then((res: DocExplainResponse) => {
        if (controller.signal.aborted) return;
        if (res.overview) {
          cacheRef.current.set(resourceId, res);
        }
        setData(res);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Could not check document guide.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      window.clearTimeout(startTimer);
      controller.abort();
    };
  }, [open, whole, resourceId]);

  useEffect(() => {
    if (!open || !whole || !data || (data.status !== 'processing' && data.status !== 'queued')) return;
    let active = true;
    const timer = window.setInterval(() => {
      void learningRequest(`/api/guide/documents/${encodeURIComponent(resourceId)}/explain/status`)
        .then((next: DocExplainResponse) => {
          if (!active) return;
          if (next.overview) {
            cacheRef.current.set(resourceId, next);
          }
          setData(next);
        })
        .catch(() => undefined);
    }, 2600);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open, whole, resourceId, data]);

  const handleGenerate = async (followUpQuestion?: string) => {
    if (generating) return;
    setGenerating(true);
    setError('');
    setUpgradePrompt('');
    try {
      const res: DocExplainResponse = await learningRequest(
        `/api/guide/documents/${encodeURIComponent(resourceId)}/explain`,
        {
          method: 'POST',
          body: JSON.stringify({
            followUpQuestion: followUpQuestion || undefined,
            requestId: crypto.randomUUID(),
          }),
        },
      );
      if (followUpQuestion && res.followUpAnswer) {
        setFollowUps((prev) => [...prev, { q: followUpQuestion, a: res.followUpAnswer! }]);
        setFollowUpInput('');
      }
      if (res.overview) {
        cacheRef.current.set(resourceId, res);
      }
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document guide unavailable right now.';
      if (
        msg.toLowerCase().includes('upgrade') ||
        msg.toLowerCase().includes('credit') ||
        msg.toLowerCase().includes('subscription')
      ) {
        setUpgradePrompt(msg);
      } else {
        setError(msg);
      }
    } finally {
      setGenerating(false);
    }
  };

  if (!open) return null;

  const lockieState =
    !whole
      ? 'pointing'
      : generating || loading
      ? 'thinking'
      : error || upgradePrompt || data?.status === 'insufficient_text'
        ? 'concerned'
        : data?.overview
          ? 'pointing'
          : 'idle';

  const sections = data?.sections;
  const jumpButton = (targetPage?: number | null) =>
    targetPage && onJumpToPage ? (
      <button
        type="button"
        onClick={() => onJumpToPage(targetPage)}
        className="inline-flex min-h-7 items-center rounded-md border border-[var(--line-strong)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"
      >
        Jump to p.{targetPage}
      </button>
    ) : null;

  return (
    <aside
      id="doc-viewer-explain-panel"
      aria-label={`Lockie ${noun} guide`}
      className="flex max-h-[62dvh] w-full shrink-0 flex-col border-t border-[var(--line)] bg-[var(--surface)] md:max-h-none md:w-96 md:border-l md:border-t-0 lg:w-[26rem]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Lockie state={lockieState} size={44} />
          <div className="min-w-0">
            <h3 className="truncate font-display text-base font-bold text-[var(--text)]">
              {whole ? <>Explain this {noun}</> : <>{word === 'slide' ? 'Slide' : 'Page'} {pageNumber}</>}
            </h3>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${noun} guide`}
          className="grid min-h-11 min-w-11 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
        >
          <X size={16} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1 border-b border-[var(--line)] p-2" role="group" aria-label="What to explain">
        {[false, true].map((value) => (
          <button key={String(value)} type="button" aria-pressed={whole === value} onClick={() => setWhole(value)}
            className={`min-h-10 rounded-lg text-sm font-semibold ${whole === value ? 'bg-[var(--surface-3)] text-[var(--text)]' : 'text-[var(--text-2)] hover:text-[var(--text)]'}`}>
            {value ? `Whole ${noun}` : `This ${word}`}
          </button>
        ))}
      </div>

      {!whole && (
        <div aria-live="polite" className="min-h-0 flex-1 overflow-y-auto p-4">
          <SlideExplanation resourceId={resourceId} page={pageNumber} word={word} asked={asked} onWholeFile={() => setWhole(true)} />
        </div>
      )}

      {whole && data?.overview && (
        <div className="flex flex-wrap gap-1 border-b border-[var(--line)] bg-[var(--surface-2)] p-2">
          {(
            [
              ['overview', 'Overview'],
              ['walkthrough', 'Walkthrough'],
              ['terms', 'Terms & Formulas'],
              ['examples', 'Worked Examples'],
              ['practice', 'Exam & Practice'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`min-h-8 rounded-lg px-2.5 text-xs font-semibold transition ${
                activeTab === id
                  ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'text-[var(--text-2)] hover:bg-[var(--surface)] hover:text-[var(--text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {whole && <div aria-live="polite" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
        {(loading || generating) && (
          <div className="space-y-2 py-2">
            <p className="text-sm text-[var(--text-2)]">
              {generating ? `Lockie is building the complete ${noun} guide…` : 'Checking cached breakdown…'}
            </p>
            <div className="h-3 w-4/5 rounded bg-[var(--surface-3)]" />
            <div className="h-3 w-full rounded bg-[var(--surface-3)]" />
            <div className="h-3 w-2/3 rounded bg-[var(--surface-3)]" />
          </div>
        )}

        {!loading && !generating && error && (
          <div
            role="alert"
            className="space-y-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]"
          >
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

        {data && (data.status === 'processing' || data.status === 'queued') && (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--accent-text)]">
                Processing document guide…
              </span>
              <span className="font-mono tabular-nums text-[var(--text-2)]">
                {data.processedPages ?? 0}/{data.totalPages ?? data.pageCount} pages
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all"
                style={{
                  width: `${Math.max(8, Math.min(100, Math.round(((data.processedPages ?? 0) * 100) / Math.max(1, data.totalPages ?? data.pageCount))))}%`,
                }}
              />
            </div>
          </div>
        )}

        {!loading && !generating && data?.status === 'failed' && (
          <div
            role="alert"
            className="space-y-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger-text)]"
          >
            <p>{data.errorMessage || 'Document explanation could not finish. Retry safely.'}</p>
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
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[#202B36]"
            >
              View LOCKD+ options
            </Link>
          </div>
        )}

        {!loading && !generating && !error && !upgradePrompt && data?.overview && sections && (
          <div className="space-y-3">
            {activeTab === 'overview' && (
              <AcademicPaperCard
                variant={hasMathContent(data.overview) ? 'paper' : 'bubble'}
                title={data.resourceTitle}
                subtitle={data.cached ? 'Cached breakdown' : 'Complete document guide'}
                content={data.overview}
              >
                {sections.examFocus.length > 0 && (
                  <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                    <p className="text-xs font-bold uppercase tracking-wide text-[var(--accent-text)]">
                      Exam Focus &amp; Takeaways
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[var(--text)]">
                      {sections.examFocus.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {sections.beyondNotes.length > 0 && (
                  <div className="mt-3 rounded-xl border border-[var(--line-strong)] bg-[var(--surface-2)] p-2.5 text-xs text-[var(--text)]">
                    <p className="font-bold text-[var(--accent-text)]">Beyond your notes</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {sections.beyondNotes.map((note, i) => (
                        <li key={i}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </AcademicPaperCard>
            )}

            {activeTab === 'walkthrough' && (
              <div className="space-y-2.5">
                {sections.walkthrough.map((step, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3 text-[var(--text)] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--accent-text)]">
                        Slide/Page {step.pageNumber} · {step.title}
                      </span>
                      {jumpButton(step.pageNumber)}
                    </div>
                    <GuideMarkdown content={step.summary} />
                    {step.keyConcept && (
                      <p className="text-[11px] font-medium text-[var(--text-2)]">
                        Key concept: {step.keyConcept}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'terms' && (
              <div className="space-y-3">
                {sections.formulas.length > 0 && (
                  <AcademicPaperCard variant="paper" title="Formulas &amp; Equations" content="">
                    <div className="space-y-2.5">
                      {sections.formulas.map((f, i) => (
                        <div key={i} className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] p-2.5 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[var(--text)]">{f.name}</span>
                            {jumpButton(f.pageNumber)}
                          </div>
                          <GuideMarkdown content={f.expression} />
                          {f.note && <p className="text-xs text-[var(--text-2)]">{f.note}</p>}
                        </div>
                      ))}
                    </div>
                  </AcademicPaperCard>
                )}
                {sections.keyTerms.map((t, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3 text-[var(--text)] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--text)]">{t.term}</span>
                      {jumpButton(t.pageNumber)}
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--text-2)]">{t.definition}</p>
                  </div>
                ))}
              </div>
            )}

            {activeTab === 'examples' && (
              <div className="space-y-3">
                {sections.workedExamples.length === 0 ? (
                  <p className="text-xs text-[var(--text-2)]">No multi-step worked examples detected in this file.</p>
                ) : (
                  sections.workedExamples.map((ex, i) => (
                    <AcademicPaperCard
                      variant="paper"
                      key={i}
                      title={ex.title}
                      sourceLabel={ex.pageNumber ? `Slide/Page ${ex.pageNumber}` : undefined}
                      content={ex.answer ? `Final Result: ${ex.answer}` : ''}
                      workedSolution={ex.steps}
                    >
                      <div className="mt-2">{jumpButton(ex.pageNumber)}</div>
                    </AcademicPaperCard>
                  ))
                )}
              </div>
            )}

            {activeTab === 'practice' && (
              <div className="space-y-3">
                {sections.practiceQuestions.map((pq, i) => (
                  <details
                    key={i}
                    className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3 text-[var(--text)]"
                  >
                    <summary className="cursor-pointer text-xs font-bold text-[var(--text)]">
                      Q{i + 1}. <GuideMarkdown content={pq.question} />
                    </summary>
                    <div className="mt-2 border-t border-[var(--line)] pt-2 text-xs text-[var(--text)]">
                      <GuideMarkdown content={pq.answer} />
                      <div className="mt-1.5">{jumpButton(pq.pageNumber)}</div>
                    </div>
                  </details>
                ))}
              </div>
            )}

            {followUps.map((item, idx) => (
              <div key={idx} className="space-y-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-3 text-xs">
                <p className="font-bold text-[var(--accent-text)]">You asked: {item.q}</p>
                <AcademicPaperCard variant={hasMathContent(item.a) ? 'paper' : 'bubble'} content={item.a} />
              </div>
            ))}

            {data.citations.length > 0 && (
              <SourcesExpander
                sources={data.citations.map((c, idx) => ({
                  id: `${data.resourceId}-${idx}`,
                  resourceId: data.resourceId,
                  pageNumber: c.page,
                  label: c.citation || `${c.title}${c.page ? ` · page ${c.page}` : ''}`,
                }))}
                onOpenSource={(src) => {
                  if (src.pageNumber && onJumpToPage) onJumpToPage(src.pageNumber);
                }}
              />
            )}
          </div>
        )}

        {!loading && !generating && !error && !upgradePrompt && data && !data.overview && (
          <div className="space-y-3 py-2">
            {data.status === 'insufficient_text' ? (
              <p className="text-sm text-[var(--text-2)]">{data.overview}</p>
            ) : (
              <>
                <p className="text-sm text-[var(--text-2)]">
                  Get Lockie&apos;s full breakdown of this {noun}: complete walkthrough, formulas, worked examples, and exam traps.
                </p>
                {data.entitlement?.remainingCredits != null && (
                  <p className="text-xs text-[var(--text-2)]">
                    Free trial credits remaining: {data.entitlement.remainingCredits}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-bold text-[#202B36] hover:opacity-95"
                >
                  <Sparkles size={15} />
                  Explain this {noun}
                </button>
              </>
            )}
          </div>
        )}
      </div>}

      {whole && data?.overview && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!followUpInput.trim() || generating) return;
            void handleGenerate(followUpInput.trim());
          }}
          className="flex items-center gap-1.5 border-t border-[var(--line)] bg-[var(--surface-2)] p-2.5"
        >
          <input
            type="text"
            value={followUpInput}
            onChange={(e) => setFollowUpInput(e.target.value)}
            disabled={generating}
            placeholder={`Ask Lockie about this ${noun}...`}
            className="min-h-10 flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={generating || !followUpInput.trim()}
            aria-label="Send follow-up question"
            className="grid min-h-10 min-w-10 place-items-center rounded-lg bg-[var(--accent)] text-[#202B36] disabled:opacity-50"
          >
            <Send size={14} />
          </button>
        </form>
      )}
    </aside>
  );
}
