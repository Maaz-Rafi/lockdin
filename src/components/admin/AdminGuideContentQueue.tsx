'use client';

import { useCallback, useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { Check, Pencil, Pin, RefreshCw, Sparkles, X } from 'lucide-react';

interface DocSectionsDraft {
  walkthrough: Array<{ pageNumber: number; title: string; summary: string; keyConcept?: string }>;
  keyTerms: Array<{ term: string; definition: string; pageNumber?: number | null }>;
  formulas: Array<{ name: string; expression: string; note?: string; pageNumber?: number | null }>;
  workedExamples: Array<{ title: string; steps: string[]; answer?: string; pageNumber?: number | null }>;
  examFocus: string[];
  practiceQuestions: Array<{ question: string; answer: string; pageNumber?: number | null }>;
  beyondNotes: string[];
}

interface ResourceOption {
  id: string;
  title: string;
  file_kind: string;
  guideStatus: string;
  guideIsShared: boolean;
}

interface ContentQueueResponse {
  explanations: Array<Record<string, unknown>>;
  docExplanations?: Array<Record<string, unknown>>;
  conceptNotes: Array<Record<string, unknown>>;
  examQuestions: Array<Record<string, unknown>>;
  jobs: Array<Record<string, unknown>>;
  resources?: ResourceOption[];
  summary: {
    draftsWaiting: number;
    approvedCount: number;
    rejectedCount: number;
    failedJobs: number;
    trialCreditsConsumed: number;
    totalCostInr: number;
  };
}

function normalizeDocSections(raw: unknown): DocSectionsDraft {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<DocSectionsDraft>;
  return {
    walkthrough: Array.isArray(s.walkthrough) ? s.walkthrough : [],
    keyTerms: Array.isArray(s.keyTerms) ? s.keyTerms : [],
    formulas: Array.isArray(s.formulas) ? s.formulas : [],
    workedExamples: Array.isArray(s.workedExamples) ? s.workedExamples : [],
    examFocus: Array.isArray(s.examFocus) ? s.examFocus : [],
    practiceQuestions: Array.isArray(s.practiceQuestions) ? s.practiceQuestions : [],
    beyondNotes: Array.isArray(s.beyondNotes) ? s.beyondNotes : [],
  };
}

type DocEditorTab = 'overview' | 'walkthrough' | 'terms' | 'examples' | 'practice';

export function AdminGuideContentQueue({
  onNotice,
  onError,
}: {
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [queue, setQueue] = useState<'explanations' | 'docExplanations' | 'conceptNotes' | 'examQuestions' | 'jobs'>('docExplanations');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'approved' | 'rejected'>('all');
  const [data, setData] = useState<ContentQueueResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');

  // Full 5-tab Document Guide generator & editor state
  const [selectedResourceId, setSelectedResourceId] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('resource') || '';
    }
    return '';
  });
  const [generatingDoc, setGeneratingDoc] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docEditorTab, setDocEditorTab] = useState<DocEditorTab>('overview');
  const [docDraftOverview, setDocDraftOverview] = useState('');
  const [docDraftSections, setDocDraftSections] = useState<DocSectionsDraft>(() => normalizeDocSections({}));
  const [savingDoc, setSavingDoc] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/guide/content?status=${statusFilter}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load content queues.');
      setData(json);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load content queues.');
    } finally {
      setLoading(false);
    }
  }, [onError, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const mutate = async (payload: Record<string, unknown>, msg: string) => {
    try {
      const res = await fetch('/api/admin/guide/content', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Action failed.');
      setEditingId(null);
      onNotice(msg);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  return (
    <div className="space-y-4">
      {data?.summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Drafts waiting', data.summary.draftsWaiting],
            ['Approved', data.summary.approvedCount],
            ['Rejected', data.summary.rejectedCount],
            ['Failed jobs', data.summary.failedJobs],
            ['Trial credits used', data.summary.trialCreditsConsumed],
            ['Guide AI cost', `₹${data.summary.totalCostInr}`],
          ].map(([label, val]) => (
            <div key={String(label)} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <p className="text-xs text-[var(--text-2)]">{label}</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--text)]">{String(val)}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            ['docExplanations', `Doc guides (${data?.docExplanations?.length ?? 0})`],
            ['explanations', `Slide notes (${data?.explanations.length ?? 0})`],
            ['conceptNotes', `Concept notes (${data?.conceptNotes.length ?? 0})`],
            ['examQuestions', `Exam questions (${data?.examQuestions.length ?? 0})`],
            ['jobs', `Generation jobs (${data?.jobs.length ?? 0})`],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setQueue(k as typeof queue)}
              className={`min-h-10 rounded-xl px-3 text-xs font-semibold ${
                queue === k
                  ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)]"
          >
            <option value="all">All statuses</option>
            <option value="draft">Drafts</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)]"
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>
      </div>

      {loading && <Shimmer label="Loading queues…" />}

      {!loading && queue === 'docExplanations' && (
        <div className="space-y-4">
          {/* Admin Centralized Generation Bar */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5 min-w-0">
              <label htmlFor="admin-doc-guide-resource" className="block text-xs font-semibold text-[var(--text)]">
                Generate Centralized Document Guide (gpt-6.1-terra)
              </label>
              <select
                id="admin-doc-guide-resource"
                value={selectedResourceId}
                onChange={(e) => setSelectedResourceId(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
              >
                <option value="">Select a PPT or PDF to generate all 5 modes…</option>
                {(data?.resources ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.guideStatus === 'approved' ? 'Approved' : r.guideStatus === 'draft' ? 'Draft ready' : 'Needs guide'})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!selectedResourceId || generatingDoc}
              onClick={async () => {
                if (!selectedResourceId) return;
                setGeneratingDoc(true);
                try {
                  const res = await fetch('/api/admin/guide/content', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      kind: 'document_explanation',
                      action: 'generate',
                      resourceId: selectedResourceId,
                      model: 'gpt-6.1-terra',
                    }),
                  });
                  const json = await res.json();
                  if (!res.ok) throw new Error(json.error || 'Could not generate document guide.');
                  onNotice(`Generated all 5 modes with ${json.item?.model || 'gpt-6.1-terra'}. Review, edit & approve below.`);
                  await load();
                  if (json.item?.id) {
                    setEditingDocId(String(json.item.id));
                    setDocEditorTab('overview');
                    setDocDraftOverview(String(json.item.overview ?? ''));
                    setDocDraftSections(normalizeDocSections(json.item.sections));
                  }
                } catch (err) {
                  onError(err instanceof Error ? err.message : 'Generation failed.');
                } finally {
                  setGeneratingDoc(false);
                }
              }}
              className="motion-press inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              <Sparkles size={14} />
              {generatingDoc ? 'Generating with Terra…' : 'Generate with gpt-6.1-terra'}
            </button>
          </div>

          {(data?.docExplanations ?? []).length === 0 ? (
            <p className="text-xs text-[var(--text-2)]">
              No full-document explanations waiting yet. Pick a PPT or PDF above to generate one with gpt-6.1-terra.
            </p>
          ) : (
            (data?.docExplanations ?? []).map((item) => {
              const id = String(item.id);
              const title = (item.resources as { title?: string } | null)?.title || String(item.resource_id);
              const isShared = Boolean(item.is_shared);
              const status = String(item.status ?? 'draft');
              const isEditingThis = editingDocId === id;
              const originBadge =
                status === 'approved' && isShared
                  ? 'Approved & Live for All'
                  : isShared
                    ? 'Admin-generated draft'
                    : 'Student-triggered draft';

              const openEditor = () => {
                setEditingDocId(id);
                setDocEditorTab('overview');
                setDocDraftOverview(String(item.overview ?? ''));
                setDocDraftSections(normalizeDocSections(item.sections_json));
              };

              const saveDoc = async (approveAfterSave: boolean) => {
                setSavingDoc(true);
                try {
                  await mutate(
                    {
                      kind: 'document_explanation',
                      action: 'edit',
                      id,
                      overview: docDraftOverview,
                      sections: docDraftSections,
                      approveAfterSave,
                    },
                    approveAfterSave
                      ? 'Saved edits & approved centralized guide for all students!'
                      : 'Saved draft edits across all 5 sections.',
                  );
                  setEditingDocId(null);
                } finally {
                  setSavingDoc(false);
                }
              };

              return (
                <div key={id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <span className="text-xs font-semibold text-[var(--text)]">
                        {title} · Full-Doc v{String(item.format_version ?? 1)}
                      </span>
                      <p className="text-[11px] text-[var(--text-2)]">
                        {originBadge} · {Number(item.total_pages ?? 0)} pages
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        status === 'approved' && isShared
                          ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success-text)]'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)]'
                      }`}
                    >
                      {status} {item.admin_pinned ? '· Pinned' : ''}
                    </span>
                  </div>

                  {!isEditingThis ? (
                    <>
                      <p className="text-xs text-[var(--text-2)] line-clamp-3">{String(item.overview ?? '')}</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={openEditor}
                          className="motion-press inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent-text)]"
                        >
                          <Pencil size={13} /> Edit / Review (5 modes)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void mutate(
                              { kind: 'document_explanation', action: 'approve', id },
                              'Approved full-document guide for all students.',
                            )
                          }
                          className="motion-press inline-flex min-h-9 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)]"
                        >
                          <Check size={14} /> Approve for All
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void mutate(
                              { kind: 'document_explanation', action: 'reject', id },
                              'Rejected full-document guide.',
                            )
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                        >
                          <X size={14} /> Reject
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void mutate(
                              { kind: 'document_explanation', action: item.admin_pinned ? 'unpin' : 'pin', id },
                              item.admin_pinned ? 'Unpinned.' : 'Pinned.',
                            )
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                        >
                          <Pin size={14} /> {item.admin_pinned ? 'Unpin' : 'Pin'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-2">
                        {(
                          [
                            ['overview', 'Overview'],
                            ['walkthrough', `Walkthrough (${docDraftSections.walkthrough.length})`],
                            ['terms', `Terms & Formulas (${docDraftSections.keyTerms.length + docDraftSections.formulas.length})`],
                            ['examples', `Worked Examples (${docDraftSections.workedExamples.length})`],
                            ['practice', `Exam & Practice (${docDraftSections.examFocus.length + docDraftSections.practiceQuestions.length})`],
                          ] as Array<[DocEditorTab, string]>
                        ).map(([k, label]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setDocEditorTab(k)}
                            className={`min-h-8 rounded-lg px-2.5 text-xs font-semibold ${
                              docEditorTab === k
                                ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                                : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {docEditorTab === 'overview' && (
                        <textarea
                          rows={8}
                          value={docDraftOverview}
                          onChange={(e) => setDocDraftOverview(e.target.value)}
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text)] leading-relaxed"
                          placeholder="Executive overview for the entire document..."
                        />
                      )}

                      {docEditorTab === 'walkthrough' && (
                        <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                          {docDraftSections.walkthrough.map((w, idx) => (
                            <div key={idx} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2">
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  value={w.pageNumber}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.walkthrough];
                                    next[idx] = { ...next[idx], pageNumber: Number(e.target.value) || 1 };
                                    setDocDraftSections({ ...docDraftSections, walkthrough: next });
                                  }}
                                  className="w-16 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)]"
                                  aria-label={`Slide number ${idx + 1}`}
                                />
                                <input
                                  type="text"
                                  value={w.title}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.walkthrough];
                                    next[idx] = { ...next[idx], title: e.target.value };
                                    setDocDraftSections({ ...docDraftSections, walkthrough: next });
                                  }}
                                  className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs font-semibold text-[var(--text)]"
                                  placeholder="Slide title"
                                />
                              </div>
                              <textarea
                                rows={3}
                                value={w.summary}
                                onChange={(e) => {
                                  const next = [...docDraftSections.walkthrough];
                                  next[idx] = { ...next[idx], summary: e.target.value };
                                  setDocDraftSections({ ...docDraftSections, walkthrough: next });
                                }}
                                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 text-xs text-[var(--text)]"
                                placeholder="Detailed teaching explanation..."
                              />
                              <input
                                type="text"
                                value={w.keyConcept || ''}
                                onChange={(e) => {
                                  const next = [...docDraftSections.walkthrough];
                                  next[idx] = { ...next[idx], keyConcept: e.target.value };
                                  setDocDraftSections({ ...docDraftSections, walkthrough: next });
                                }}
                                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text-2)]"
                                placeholder="Key concept (optional)"
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {docEditorTab === 'terms' && (
                        <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[var(--text)]">Key Terms</p>
                            {docDraftSections.keyTerms.map((t, idx) => (
                              <div key={idx} className="grid gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 sm:grid-cols-3">
                                <input
                                  type="text"
                                  value={t.term}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.keyTerms];
                                    next[idx] = { ...next[idx], term: e.target.value };
                                    setDocDraftSections({ ...docDraftSections, keyTerms: next });
                                  }}
                                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs font-semibold text-[var(--text)]"
                                  placeholder="Term"
                                />
                                <textarea
                                  rows={2}
                                  value={t.definition}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.keyTerms];
                                    next[idx] = { ...next[idx], definition: e.target.value };
                                    setDocDraftSections({ ...docDraftSections, keyTerms: next });
                                  }}
                                  className="sm:col-span-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 text-xs text-[var(--text)]"
                                  placeholder="Definition"
                                />
                              </div>
                            ))}
                          </div>
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[var(--text)]">Formulas (KaTeX supported)</p>
                            {docDraftSections.formulas.map((f, idx) => (
                              <div key={idx} className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
                                <input
                                  type="text"
                                  value={f.name}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.formulas];
                                    next[idx] = { ...next[idx], name: e.target.value };
                                    setDocDraftSections({ ...docDraftSections, formulas: next });
                                  }}
                                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs font-semibold text-[var(--text)]"
                                  placeholder="Formula name"
                                />
                                <input
                                  type="text"
                                  value={f.expression}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.formulas];
                                    next[idx] = { ...next[idx], expression: e.target.value };
                                    setDocDraftSections({ ...docDraftSections, formulas: next });
                                  }}
                                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono text-xs text-[var(--text)]"
                                  placeholder="Expression ($...$)"
                                />
                                <input
                                  type="text"
                                  value={f.note || ''}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.formulas];
                                    next[idx] = { ...next[idx], note: e.target.value };
                                    setDocDraftSections({ ...docDraftSections, formulas: next });
                                  }}
                                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text-2)]"
                                  placeholder="Note / variable meanings"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {docEditorTab === 'examples' && (
                        <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                          {docDraftSections.workedExamples.map((ex, idx) => (
                            <div key={idx} className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                              <input
                                type="text"
                                value={ex.title}
                                onChange={(e) => {
                                  const next = [...docDraftSections.workedExamples];
                                  next[idx] = { ...next[idx], title: e.target.value };
                                  setDocDraftSections({ ...docDraftSections, workedExamples: next });
                                }}
                                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs font-semibold text-[var(--text)]"
                                placeholder="Example title"
                              />
                              <textarea
                                rows={4}
                                value={(ex.steps || []).join('\n')}
                                onChange={(e) => {
                                  const next = [...docDraftSections.workedExamples];
                                  next[idx] = { ...next[idx], steps: e.target.value.split('\n').filter(Boolean) };
                                  setDocDraftSections({ ...docDraftSections, workedExamples: next });
                                }}
                                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 text-xs text-[var(--text)]"
                                placeholder="One step per line"
                              />
                              <input
                                type="text"
                                value={ex.answer || ''}
                                onChange={(e) => {
                                  const next = [...docDraftSections.workedExamples];
                                  next[idx] = { ...next[idx], answer: e.target.value };
                                  setDocDraftSections({ ...docDraftSections, workedExamples: next });
                                }}
                                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)]"
                                placeholder="Final answer"
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {docEditorTab === 'practice' && (
                        <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                          <div className="space-y-1.5">
                            <p className="text-xs font-semibold text-[var(--text)]">Exam Focus (one takeaway per line)</p>
                            <textarea
                              rows={4}
                              value={docDraftSections.examFocus.join('\n')}
                              onChange={(e) =>
                                setDocDraftSections({
                                  ...docDraftSections,
                                  examFocus: e.target.value.split('\n').filter((line) => line.trim().length > 0),
                                })
                              }
                              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs text-[var(--text)]"
                            />
                          </div>
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[var(--text)]">Practice Questions</p>
                            {docDraftSections.practiceQuestions.map((q, idx) => (
                              <div key={idx} className="space-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
                                <textarea
                                  rows={2}
                                  value={q.question}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.practiceQuestions];
                                    next[idx] = { ...next[idx], question: e.target.value };
                                    setDocDraftSections({ ...docDraftSections, practiceQuestions: next });
                                  }}
                                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 text-xs font-medium text-[var(--text)]"
                                  placeholder="Question"
                                />
                                <textarea
                                  rows={2}
                                  value={q.answer}
                                  onChange={(e) => {
                                    const next = [...docDraftSections.practiceQuestions];
                                    next[idx] = { ...next[idx], answer: e.target.value };
                                    setDocDraftSections({ ...docDraftSections, practiceQuestions: next });
                                  }}
                                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 text-xs text-[var(--text-2)]"
                                  placeholder="Answer"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border)]">
                        <button
                          type="button"
                          disabled={savingDoc}
                          onClick={() => void saveDoc(false)}
                          className="motion-press inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)] disabled:opacity-50"
                        >
                          Save draft
                        </button>
                        <button
                          type="button"
                          disabled={savingDoc}
                          onClick={() => void saveDoc(true)}
                          className="motion-press inline-flex min-h-9 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)] disabled:opacity-50"
                        >
                          <Check size={14} /> {savingDoc ? 'Saving…' : 'Save & Approve for Everyone'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingDocId(null)}
                          className="inline-flex min-h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs text-[var(--text-2)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {!loading && queue === 'explanations' && (
        <div className="space-y-3">
          {(data?.explanations ?? []).map((item) => {
            const id = String(item.id);
            const refs = Array.isArray(item.source_references) ? item.source_references : [];
            const title = (item.resources as { title?: string } | null)?.title || String(item.resource_id);
            const isEditing = editingId === id;
            return (
              <div key={id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs">
                    <span className="font-semibold text-[var(--text)]">{title}</span>
                    <span className="text-[var(--text-2)]"> · Page {String(item.page_number)} · {String(item.mode)} · v{String(item.version ?? 1)}</span>
                  </div>
                  <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-xs font-medium capitalize text-[var(--text)]">
                    {String(item.status)} {item.admin_pinned ? '· Pinned' : ''}
                  </span>
                </div>

                {isEditing ? (
                  <div className="space-y-2">
                    <textarea
                      rows={4}
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-sm text-[var(--text)]"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void mutate({ kind: 'explanation', action: 'edit', id, content: editBody }, 'Saved explanation edit.')}
                        className="min-h-10 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)]"
                      >
                        Save edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-10 rounded-xl border border-[var(--border)] px-3 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text)] whitespace-pre-wrap line-clamp-4">
                    {String(item.explanation_content)}
                  </p>
                )}

                <p className="text-xs text-[var(--text-2)]">
                  Citations ({refs.length}): {refs.length ? refs.map((r: { citation?: string; title?: string }) => r.citation || r.title).join(', ') : 'Missing source references (blocked from publishing)'}
                </p>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void mutate({ kind: 'explanation', action: 'approve', id }, 'Approved & published explanation.')}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)]"
                  >
                    <Check size={14} /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => void mutate({ kind: 'explanation', action: 'reject', id }, 'Rejected explanation.')}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                  >
                    <X size={14} /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => void mutate({ kind: 'explanation', action: item.admin_pinned ? 'unpin' : 'pin', id }, item.admin_pinned ? 'Unpinned.' : 'Pinned.')}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                  >
                    <Pin size={14} /> {item.admin_pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditingId(id); setEditBody(String(item.explanation_content)); }}
                    className="min-h-10 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                  >
                    Edit
                  </button>
                </div>
              </div>
            );
          })}
          {!data?.explanations?.length && <p className="text-sm text-[var(--text-2)]">No explanations in this filter.</p>}
        </div>
      )}

      {!loading && queue === 'conceptNotes' && (
        <div className="space-y-3">
          {(data?.conceptNotes ?? []).map((item) => {
            const id = String(item.id);
            const refs = Array.isArray(item.source_references) ? item.source_references : [];
            const topicName = (item.topics as { name?: string } | null)?.name || String(item.topic_id);
            const isEditing = editingId === id;
            return (
              <div key={id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text)]">{topicName} · v{String(item.version ?? 1)}</span>
                  <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 capitalize">{String(item.status)}</span>
                </div>
                {isEditing ? (
                  <div className="space-y-2">
                    <textarea rows={5} value={editBody} onChange={(e) => setEditBody(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 text-sm text-[var(--text)]" />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => void mutate({ kind: 'concept_note', action: 'edit', id, content: editBody }, 'Saved concept note edit.')} className="min-h-10 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)]">Save edit</button>
                      <button type="button" onClick={() => setEditingId(null)} className="min-h-10 rounded-xl border border-[var(--border)] px-3 text-xs">Cancel</button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text)] whitespace-pre-wrap line-clamp-5">{String(item.content)}</p>
                )}
                <p className="text-xs text-[var(--text-2)]">
                  Citations ({refs.length}): {refs.length ? refs.map((r: { citation?: string; title?: string }) => r.citation || r.title).join(', ') : 'Missing source references'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void mutate({ kind: 'concept_note', action: 'approve', id }, 'Approved concept notes.')} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)]"><Check size={14} /> Approve</button>
                  <button type="button" onClick={() => void mutate({ kind: 'concept_note', action: 'reject', id }, 'Rejected concept notes.')} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold"><X size={14} /> Reject</button>
                  <button type="button" onClick={() => { setEditingId(id); setEditBody(String(item.content)); }} className="min-h-10 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold">Edit</button>
                </div>
              </div>
            );
          })}
          {!data?.conceptNotes?.length && <p className="text-sm text-[var(--text-2)]">No concept notes in this filter.</p>}
        </div>
      )}

      {!loading && queue === 'examQuestions' && (
        <div className="space-y-3">
          {(data?.examQuestions ?? []).map((item) => {
            const id = String(item.id);
            const refs = Array.isArray(item.source_references) ? item.source_references : [];
            const topicName = (item.topics as { name?: string } | null)?.name || String(item.topic_id);
            return (
              <div key={id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--text)]">{topicName} · {String(item.source_kind)}</span>
                  <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 capitalize">{String(item.status)}</span>
                </div>
                <p className="text-sm text-[var(--text)]">{String(item.question_text)}</p>
                <p className="text-xs text-[var(--text-2)]">
                  Citations ({refs.length}): {refs.length ? refs.map((r: { citation?: string; title?: string }) => r.citation || r.title).join(', ') : 'Missing source references'}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => void mutate({ kind: 'exam_question', action: 'approve', id }, 'Approved question.')} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)]"><Check size={14} /> Approve</button>
                  <button type="button" onClick={() => void mutate({ kind: 'exam_question', action: 'reject', id }, 'Rejected question.')} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold"><X size={14} /> Reject</button>
                </div>
              </div>
            );
          })}
          {!data?.examQuestions?.length && <p className="text-sm text-[var(--text-2)]">No likely exam questions in this filter.</p>}
        </div>
      )}

      {!loading && queue === 'jobs' && (
        <div className="space-y-2.5">
          {(data?.jobs ?? []).map((job) => (
            <div key={String(job.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
              <div>
                <span className="font-semibold text-[var(--text)]">{String(job.job_type)}</span>
                <span className="text-[var(--text-2)]"> · {String(job.target_key)} · {String(job.status)}</span>
                {Boolean(job.error_message) && <p className="text-[var(--danger-text)] mt-1">{String(job.error_message)}</p>}
              </div>
              {job.status === 'failed' && (
                <button
                  type="button"
                  onClick={() => void mutate({ kind: 'job', action: 'retry', id: String(job.id) }, 'Job re-queued.')}
                  className="min-h-10 rounded-xl border border-[var(--border)] px-3 font-semibold text-[var(--text)]"
                >
                  Retry
                </button>
              )}
            </div>
          ))}
          {!data?.jobs?.length && <p className="text-sm text-[var(--text-2)]">No generation jobs recorded yet.</p>}
        </div>
      )}
    </div>
  );
}
