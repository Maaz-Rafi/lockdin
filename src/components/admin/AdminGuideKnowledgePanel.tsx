'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { History, Plus, RefreshCw, RotateCcw, Save } from 'lucide-react';

interface KnowledgeEntry {
  id: string;
  slug: string;
  title: string;
  category: 'navigation' | 'study' | 'practice' | 'membership' | 'support';
  route: string;
  summary: string;
  body: string;
  keywords: string[];
  is_published: boolean;
  version: number;
}

interface KnowledgeVersion {
  id: string;
  version: number;
  title: string;
  route: string;
  summary: string;
  body: string;
  edit_note: string;
  edited_by: string;
  created_at: string;
}

export function AdminGuideKnowledgePanel({
  onNotice,
  onError,
}: {
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<Partial<KnowledgeEntry> | null>(null);
  const [versionsFor, setVersionsFor] = useState<string | null>(null);
  const [versions, setVersions] = useState<KnowledgeVersion[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/guide/knowledge', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load knowledge entries.');
      setEntries(json.entries ?? []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not load knowledge entries.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const loadVersions = async (id: string) => {
    setVersionsFor(id);
    const res = await fetch(`/api/admin/guide/knowledge?historyFor=${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    const json = await res.json().catch(() => null);
    setVersions(json?.versions ?? []);
  };

  const saveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/guide/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save entry.');
      onNotice(editing.id ? 'Updated knowledge entry.' : 'Created knowledge entry.');
      setEditing(null);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save entry.');
    } finally {
      setBusy(false);
    }
  };

  const rollback = async (id: string, versionNumber: number) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/guide/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rollback', id, versionNumber }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Rollback failed.');
      onNotice(`Rolled back to v${versionNumber}.`);
      setVersionsFor(null);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-[var(--text)]">
            Lockie Site Knowledge ({entries.length})
          </h2>
          <p className="text-xs text-[var(--text-2)]">
            Verified student routes and platform explanations used by the floating Lockie assistant.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() =>
              setEditing({
                title: '',
                route: '/',
                category: 'navigation',
                summary: '',
                body: '',
                keywords: [],
                is_published: true,
              })
            }
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 text-xs font-bold text-[#202B36]"
          >
            <Plus className="h-3.5 w-3.5" />
            New entry
          </button>
        </div>
      </div>

      {editing && (
        <form
          onSubmit={saveEntry}
          className="space-y-3 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-4"
        >
          <h3 className="text-sm font-bold text-[var(--text)]">
            {editing.id ? `Edit: ${editing.title}` : 'Create Knowledge Entry'}
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-2)]">Title</span>
              <input
                required
                type="text"
                value={editing.title ?? ''}
                onChange={(e) => setEditing((prev) => ({ ...prev, title: e.target.value }))}
                className="min-h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[var(--text)]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-2)]">Route (starts with /)</span>
              <input
                required
                type="text"
                value={editing.route ?? '/'}
                onChange={(e) => setEditing((prev) => ({ ...prev, route: e.target.value }))}
                className="min-h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[var(--text)]"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--text-2)]">Category</span>
              <select
                value={editing.category ?? 'navigation'}
                onChange={(e) =>
                  setEditing((prev) => ({
                    ...prev,
                    category: e.target.value as KnowledgeEntry['category'],
                  }))
                }
                className="min-h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[var(--text)]"
              >
                <option value="navigation">Navigation</option>
                <option value="study">Study</option>
                <option value="practice">Practice</option>
                <option value="membership">Membership</option>
                <option value="support">Support</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="text-[var(--text-2)]">Summary</span>
            <input
              type="text"
              value={editing.summary ?? ''}
              onChange={(e) => setEditing((prev) => ({ ...prev, summary: e.target.value }))}
              className="min-h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[var(--text)]"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-[var(--text-2)]">Detailed Guidance</span>
            <textarea
              rows={3}
              value={editing.body ?? ''}
              onChange={(e) => setEditing((prev) => ({ ...prev, body: e.target.value }))}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-[var(--text)]"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--text)]">
            <input
              type="checkbox"
              checked={editing.is_published !== false}
              onChange={(e) => setEditing((prev) => ({ ...prev, is_published: e.target.checked }))}
            />
            Published to students
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-bold text-[#202B36]"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="inline-flex min-h-9 items-center rounded-lg border border-[var(--border)] px-3 text-xs text-[var(--text-2)]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {entries.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-2"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[var(--text)]">{item.title}</span>
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent-text)]">
                    {item.route}
                  </span>
                  <span className="text-[11px] text-[var(--text-2)]">v{item.version}</span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-2)]">{item.summary}</p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => void loadVersions(item.id)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs text-[var(--text-2)] hover:text-[var(--text)]"
                >
                  <History className="h-3 w-3" />
                  History
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="inline-flex min-h-8 items-center rounded-lg bg-[var(--accent-soft)] px-2.5 text-xs font-semibold text-[var(--accent-text)]"
                >
                  Edit
                </button>
              </div>
            </div>
            {versionsFor === item.id && (
              <div className="mt-2 space-y-1.5 border-t border-[var(--border)] pt-2">
                <p className="text-[11px] font-bold text-[var(--text-2)]">Previous Versions</p>
                {versions.length === 0 ? (
                  <p className="text-xs text-[var(--text-2)]">No prior snapshots yet.</p>
                ) : (
                  versions.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg)] px-2.5 py-1.5 text-xs"
                    >
                      <span>
                        v{v.version} · {v.title} ({v.edit_note || 'snapshot'})
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void rollback(item.id, v.version)}
                        className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--amber-soft-text)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Rollback
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
