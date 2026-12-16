'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Pin, RefreshCw, X } from 'lucide-react';

interface ContentQueueResponse {
  explanations: Array<Record<string, unknown>>;
  docExplanations?: Array<Record<string, unknown>>;
  conceptNotes: Array<Record<string, unknown>>;
  examQuestions: Array<Record<string, unknown>>;
  jobs: Array<Record<string, unknown>>;
  summary: {
    draftsWaiting: number;
    approvedCount: number;
    rejectedCount: number;
    failedJobs: number;
    trialCreditsConsumed: number;
    totalCostInr: number;
  };
}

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
                  ? 'bg-[var(--blue)] text-[var(--on-accent)]'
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

      {loading && <p className="text-sm text-[var(--text-2)]">Loading queues…</p>}

      {!loading && queue === 'docExplanations' && (
        <div className="space-y-3">
          {(data?.docExplanations ?? []).length === 0 ? (
            <p className="text-xs text-[var(--text-2)]">No full-document explanations waiting yet.</p>
          ) : (
            (data?.docExplanations ?? []).map((item) => {
              const id = String(item.id);
              const title = (item.resources as { title?: string } | null)?.title || String(item.resource_id);
              return (
                <div key={id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text)]">
                      {title} · Full-Doc v{String(item.format_version ?? 1)}
                    </span>
                    <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-xs font-medium capitalize text-[var(--text)]">
                      {String(item.status)} {item.admin_pinned ? '· Pinned' : ''}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-2)] line-clamp-3">{String(item.overview ?? '')}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void mutate({ kind: 'document_explanation', action: 'approve', id }, 'Approved full-document guide for sharing.')}
                      className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)]"
                    >
                      <Check size={14} /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void mutate({ kind: 'document_explanation', action: 'reject', id }, 'Rejected full-document guide.')}
                      className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                    >
                      <X size={14} /> Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => void mutate({ kind: 'document_explanation', action: item.admin_pinned ? 'unpin' : 'pin', id }, item.admin_pinned ? 'Unpinned.' : 'Pinned.')}
                      className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
                    >
                      <Pin size={14} /> {item.admin_pinned ? 'Unpin' : 'Pin'}
                    </button>
                  </div>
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
