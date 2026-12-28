'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import Link from 'next/link';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calendar,
  CheckCircle2,
  Edit3,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { learningRequest } from '@/components/learning/use-learning';
import { useAdminSemester } from '@/components/admin/AdminSemesterContext';
import { formatSemesterLabel } from '@/lib/learning/semesters.mjs';
import type { AcademicBatch, AcademicSemester, LearningSubject, Publication, SemesterSubject } from '@/lib/learning/types';

type SubjectStats = Record<string, { chapters: number; resources: number }>;

type SemesterData = {
  migrationRequired: boolean;
  batches?: AcademicBatch[];
  semesters: AcademicSemester[];
  assignments: SemesterSubject[];
  subjects: LearningSubject[];
  statsBySubject: SubjectStats;
};

type FormState = {
  id?: string;
  name: string;
  semester_number: number;
  academic_year: string;
  batch_label: string;
  batch_id: string;
  description: string;
  sort_order: number;
  status: Publication;
  is_current: boolean;
};

const emptyForm: FormState = {
  name: '',
  semester_number: 1,
  academic_year: '2026–27',
  batch_label: '',
  batch_id: '',
  description: '',
  sort_order: 0,
  status: 'draft',
  is_current: false,
};

const inputClass =
  'w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none';
const buttonClass =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)] hover:bg-[var(--surface-3)] disabled:opacity-40';
const primaryClass =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-[var(--on-accent)] hover:opacity-90 disabled:opacity-40';

const statusBadge: Record<Publication, string> = {
  published: 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]',
  draft: 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]',
  archived: 'bg-[var(--surface-3)] text-[var(--text-2)] border-[var(--line-strong)]',
};

export function SemesterManager() {
  const { reloadSemesters } = useAdminSemester();
  const [data, setData] = useState<SemesterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Publication>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [batchFormOpen, setBatchFormOpen] = useState(false);
  const [batchDraft, setBatchDraft] = useState({ name: '', slug: '', description: '' });
  const [rolloutTarget, setRolloutTarget] = useState<{
    semester: AcademicSemester;
    mode: 'now' | 'scheduled';
    effectiveAt: string;
  } | null>(null);
  const [managingId, setManagingId] = useState<string | null>(null);
  const [draftOrder, setDraftOrder] = useState<string[]>([]);

  const reload = useCallback(async () => {
    const result = (await learningRequest('/api/admin/semesters')) as SemesterData;
    setData(result);
    return result;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    learningRequest('/api/admin/semesters', { signal: controller.signal })
      .then((result) => {
        setData(result as SemesterData);
        setError('');
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Semesters could not be loaded.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const subjectMap = useMemo(
    () => new Map((data?.subjects ?? []).map((subject) => [subject.id, subject])),
    [data?.subjects],
  );

  const assignmentsBySemester = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of data?.assignments ?? []) {
      const list = map.get(link.semester_id) ?? [];
      list.push(link.subject_id);
      map.set(link.semester_id, list);
    }
    return map;
  }, [data?.assignments]);

  const unassignedPublishedSubjects = useMemo(() => {
    if (!data) return [];
    const publishedSemesterIds = new Set(
      data.semesters.filter((semester) => semester.status === 'published').map((semester) => semester.id),
    );
    const assignedIds = new Set(
      data.assignments.filter((link) => publishedSemesterIds.has(link.semester_id)).map((link) => link.subject_id),
    );
    return data.subjects.filter((subject) => subject.status === 'published' && !assignedIds.has(subject.id));
  }, [data]);

  const activeBatches = useMemo(
    () => (data?.batches ?? []).filter((b) => b.status !== 'archived'),
    [data?.batches],
  );
  const batchMap = useMemo(
    () => new Map((data?.batches ?? []).map((b) => [b.id, b])),
    [data?.batches],
  );

  const filteredSemesters = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (data?.semesters ?? []).filter((semester) => {
      if (statusFilter !== 'all' && semester.status !== statusFilter) return false;
      if (batchFilter !== 'all' && semester.batch_id !== batchFilter) return false;
      if (!query) return true;
      return `${semester.name} ${semester.academic_year} ${semester.batch_label} ${semester.description}`
        .toLowerCase()
        .includes(query);
    });
  }, [data?.semesters, search, statusFilter, batchFilter]);

  async function runAction(work: () => Promise<void>, successText: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      await reload();
      setNotice(successText);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save semester changes.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openCreate() {
    const defaultBatchId = batchFilter !== 'all' ? batchFilter : activeBatches[0]?.id ?? '';
    const batch = defaultBatchId ? batchMap.get(defaultBatchId) : null;
    const sameBatchCount = defaultBatchId
      ? (data?.semesters ?? []).filter((s) => s.batch_id === defaultBatchId).length
      : (data?.semesters.length ?? 0);
    const nextNumber = Math.min(24, sameBatchCount + 1);
    setForm({
      ...emptyForm,
      name: `Semester ${nextNumber}`,
      semester_number: nextNumber,
      batch_id: defaultBatchId,
      batch_label: batch?.name || '',
      sort_order: data?.semesters.length ?? 0,
    });
    setNotice('');
    setError('');
  }

  function openEdit(semester: AcademicSemester) {
    setForm({
      id: semester.id,
      name: semester.name,
      semester_number: semester.semester_number,
      academic_year: semester.academic_year,
      batch_label: semester.batch_label,
      batch_id: semester.batch_id || '',
      description: semester.description,
      sort_order: semester.sort_order,
      status: semester.status,
      is_current: semester.is_current,
    });
    setNotice('');
    setError('');
  }

  function openAssign(semesterId: string) {
    if (managingId === semesterId) {
      setManagingId(null);
      return;
    }
    setManagingId(semesterId);
    setDraftOrder(assignmentsBySemester.get(semesterId) ?? []);
    setNotice('');
    setError('');
  }

  function moveSubject(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= draftOrder.length) return;
    const next = [...draftOrder];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setDraftOrder(next);
  }

  async function submitForm(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    const isEdit = Boolean(form.id);
    const ok = await runAction(
      async () => {
        await learningRequest('/api/admin/semesters', {
          method: 'POST',
          body: JSON.stringify({
            action: isEdit ? 'update' : 'create',
            ...form,
          }),
        });
      },
      isEdit ? 'Semester updated.' : 'Semester created.',
    );
    if (ok) setForm(null);
  }

  async function changeStatus(semester: AcademicSemester, status: Publication) {
    const verb =
      status === 'published'
        ? semester.status === 'archived'
          ? 'Semester restored and published.'
          : 'Semester published.'
        : status === 'archived'
          ? 'Semester archived. Assigned subjects and resources remain preserved.'
          : 'Semester moved to draft.';
    await runAction(
      async () => {
        await learningRequest('/api/admin/semesters', {
          method: 'POST',
          body: JSON.stringify({ action: 'status', id: semester.id, status }),
        });
      },
      verb,
    );
  }

  async function deleteSemester(semester: AcademicSemester) {
    const warning =
      semester.status === 'published'
        ? `Permanently delete LIVE semester "${semester.name}"? Assigned subjects will remain intact, but their link to this semester will be removed.`
        : `Permanently delete semester "${semester.name}"? This cannot be undone.`;
    if (!window.confirm(warning)) return;
    await runAction(
      async () => {
        await learningRequest('/api/admin/semesters', {
          method: 'POST',
          body: JSON.stringify({ action: 'delete', id: semester.id, confirmed: true }),
        });
      },
      `Semester "${semester.name}" permanently deleted.`,
    );
  }

  function activateLatest(semester: AcademicSemester) {
    setRolloutTarget({
      semester,
      mode: 'now',
      effectiveAt: '',
    });
  }

  async function confirmRollout() {
    if (!rolloutTarget) return;
    const { semester, mode, effectiveAt } = rolloutTarget;
    if (mode === 'scheduled' && !effectiveAt) {
      setError('Pick an effective date and time for scheduled rollout.');
      return;
    }
    const iso = mode === 'scheduled' ? new Date(effectiveAt).toISOString() : undefined;
    const ok = await runAction(
      async () => {
        await learningRequest('/api/admin/semesters', {
          method: 'POST',
          body: JSON.stringify({
            action: 'activate_latest',
            semester_id: semester.id,
            ...(iso ? { effective_from: iso } : {}),
          }),
        });
        await reloadSemesters();
      },
      mode === 'scheduled'
        ? `${formatSemesterLabel(semester)} rollout scheduled.`
        : `${formatSemesterLabel(semester)} is now Current for its batch.`,
    );
    if (ok) setRolloutTarget(null);
  }

  async function createBatch(event: React.FormEvent) {
    event.preventDefault();
    const ok = await runAction(
      async () => {
        await learningRequest('/api/admin/semesters', {
          method: 'POST',
          body: JSON.stringify({
            action: 'create-batch',
            name: batchDraft.name,
            slug: batchDraft.slug || undefined,
            description: batchDraft.description || undefined,
          }),
        });
        await reloadSemesters();
      },
      `Batch "${batchDraft.name}" created.`,
    );
    if (ok) {
      setBatchFormOpen(false);
      setBatchDraft({ name: '', slug: '', description: '' });
    }
  }

  async function saveAssignments(semesterId: string) {
    const ok = await runAction(
      async () => {
        await learningRequest('/api/admin/semesters', {
          method: 'POST',
          body: JSON.stringify({
            action: 'assign',
            semester_id: semesterId,
            subject_ids: draftOrder,
          }),
        });
      },
      'Semester subject assignments and order saved.',
    );
    if (ok) setManagingId(null);
  }

  const publishedCount = (data?.semesters ?? []).filter((item) => item.status === 'published').length;
  const draftCount = (data?.semesters ?? []).filter((item) => item.status === 'draft').length;
  const archivedCount = (data?.semesters ?? []).filter((item) => item.status === 'archived').length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">
            <Calendar className="h-3.5 w-3.5" />
            Curriculum Organization
          </p>
          <h1 className="text-2xl font-bold text-[var(--text)]">Academic Semesters</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-2)]">
            Create and publish semesters across academic years, assign or reuse existing subjects without copying notes, and control display order for students.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/subjects" className={buttonClass}>
            <BookOpen className="h-3.5 w-3.5" />
            Manage Subjects &amp; Chapters
          </Link>
          <button
            type="button"
            className={buttonClass}
            disabled={busy || Boolean(data?.migrationRequired)}
            onClick={() => setBatchFormOpen((v) => !v)}
          >
            <Layers className="h-3.5 w-3.5" />
            New batch
          </button>
          <button
            type="button"
            className={primaryClass}
            disabled={busy || Boolean(data?.migrationRequired)}
            onClick={openCreate}
          >
            <Plus className="h-3.5 w-3.5" />
            New semester
          </button>
        </div>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-[var(--danger)] bg-[var(--surface-3)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-sm text-[var(--accent-text)]">
          {notice}
        </p>
      )}

      {data?.migrationRequired && (
        <section className="rounded-xl border border-[var(--warning)] bg-[var(--accent-soft)] p-4 text-sm text-[var(--amber-soft-text)]">
          <h2 className="font-bold">Database migration required on this environment</h2>
          <p className="mt-1 text-xs leading-relaxed">
            The <code className="rounded bg-[var(--bg)] px-1.5 py-0.5">academic_semesters</code> migration has not been applied to the connected Supabase database yet. Existing subjects and notes continue working safely via legacy semester numbers until the migration is applied.
          </p>
        </section>
      )}

      {loading && <Shimmer label="Loading academic semesters…" />}

      {data && (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-label="Semester summary">
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <div className="text-xs font-semibold text-[var(--text-2)]">Total Semesters</div>
              <div className="mt-1 text-2xl font-bold">{data.semesters.length}</div>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <div className="text-xs font-semibold text-[var(--text-2)]">Published</div>
              <div className="mt-1 text-2xl font-bold text-[var(--accent-text)]">{publishedCount}</div>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <div className="text-xs font-semibold text-[var(--text-2)]">Draft</div>
              <div className="mt-1 text-2xl font-bold text-[var(--accent-text)]">{draftCount}</div>
            </div>
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <div className="text-xs font-semibold text-[var(--text-2)]">Archived</div>
              <div className="mt-1 text-2xl font-bold text-[var(--text-2)]">{archivedCount}</div>
            </div>
            <div className="col-span-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 lg:col-span-1">
              <div className="text-xs font-semibold text-[var(--text-2)]">Unassigned Subjects</div>
              <div className="mt-1 text-2xl font-bold">{unassignedPublishedSubjects.length}</div>
            </div>
          </section>

          {batchFormOpen && (
            <form
              onSubmit={createBatch}
              className="space-y-4 rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">Create academic batch</h2>
                <button type="button" className={buttonClass} onClick={() => setBatchFormOpen(false)}>
                  Cancel
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Batch name *
                  <input
                    required
                    maxLength={80}
                    className={inputClass}
                    placeholder="e.g. BBA Batch 2027"
                    value={batchDraft.name}
                    onChange={(e) => setBatchDraft({ ...batchDraft, name: e.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Slug (optional)
                  <input
                    maxLength={80}
                    className={inputClass}
                    placeholder="e.g. bba-27"
                    value={batchDraft.slug}
                    onChange={(e) => setBatchDraft({ ...batchDraft, slug: e.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Description (optional)
                  <input
                    maxLength={400}
                    className={inputClass}
                    placeholder="e.g. BBA Batch 2027–30"
                    value={batchDraft.description}
                    onChange={(e) => setBatchDraft({ ...batchDraft, description: e.target.value })}
                  />
                </label>
              </div>
              <button type="submit" disabled={busy} className={primaryClass}>
                <Save className="h-3.5 w-3.5" />
                Save batch
              </button>
            </form>
          )}

          {activeBatches.length > 0 && (
            <section className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-2)]">Batches:</span>
              <button
                type="button"
                onClick={() => setBatchFilter('all')}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  batchFilter === 'all'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text-2)]'
                }`}
              >
                All batches
              </button>
              {activeBatches.map((batch) => {
                const cur = batch.current_semester_id
                  ? data.semesters.find((s) => s.id === batch.current_semester_id)
                  : null;
                return (
                  <button
                    key={batch.id}
                    type="button"
                    onClick={() => setBatchFilter(batch.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      batchFilter === batch.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text-2)]'
                    }`}
                  >
                    {batch.name}
                    {cur ? ` · ${cur.name}` : ''}
                  </button>
                );
              })}
            </section>
          )}

          {form && (
            <form
              onSubmit={submitForm}
              className="space-y-4 rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">{form.id ? 'Edit semester' : 'Create semester'}</h2>
                <button type="button" className={buttonClass} onClick={() => setForm(null)}>
                  Cancel
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Display name *
                  <input
                    required
                    maxLength={120}
                    className={inputClass}
                    placeholder="e.g. Semester 2"
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Semester number *
                  <input
                    type="number"
                    required
                    min={1}
                    max={24}
                    className={inputClass}
                    value={form.semester_number}
                    onChange={(event) => setForm({ ...form, semester_number: Number(event.target.value) })}
                  />
                </label>
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Academic year / session
                  <input
                    maxLength={40}
                    className={inputClass}
                    placeholder="e.g. 2026–27"
                    value={form.academic_year}
                    onChange={(event) => setForm({ ...form, academic_year: event.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Batch *
                  <select
                    className={inputClass}
                    value={form.batch_id}
                    onChange={(event) => {
                      const b = batchMap.get(event.target.value);
                      setForm({
                        ...form,
                        batch_id: event.target.value,
                        batch_label: b?.name || form.batch_label,
                      });
                    }}
                  >
                    <option value="">Unassigned / Shared</option>
                    {activeBatches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Batch badge text (optional)
                  <input
                    maxLength={80}
                    className={inputClass}
                    placeholder="e.g. BBA '26"
                    value={form.batch_label}
                    onChange={(event) => setForm({ ...form, batch_label: event.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Display order
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    className={inputClass}
                    value={form.sort_order}
                    onChange={(event) => setForm({ ...form, sort_order: Number(event.target.value) })}
                  />
                </label>
                <label className="grid gap-1 text-xs text-[var(--text-2)]">
                  Status
                  <select
                    className={inputClass}
                    value={form.status}
                    onChange={(event) => setForm({ ...form, status: event.target.value as Publication })}
                  >
                    <option value="draft">Draft (admin only)</option>
                    <option value="published">Published (visible to students)</option>
                    <option value="archived">Archived (hidden, preserves data)</option>
                  </select>
                </label>
              </div>
              <label className="grid gap-1 text-xs text-[var(--text-2)]">
                Description (optional)
                <textarea
                  rows={2}
                  maxLength={500}
                  className={inputClass}
                  placeholder="Optional overview of curriculum focus or cohort details"
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--text)]">
                <input
                  type="checkbox"
                  className="accent-[var(--accent)]"
                  checked={form.is_current}
                  onChange={(event) => setForm({ ...form, is_current: event.target.checked })}
                />
                Mark as active / current semester
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={primaryClass} disabled={busy}>
                  <Save className="h-3.5 w-3.5" />
                  {form.id ? 'Save semester' : 'Create semester'}
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter semesters by status">
              {(['all', 'published', 'draft', 'archived'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={statusFilter === status}
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize ${
                    statusFilter === status
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--line)] bg-[var(--surface)] text-[var(--text-2)] hover:text-[var(--text)]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            <input
              type="search"
              aria-label="Search semesters"
              placeholder="Search by semester, year, or batch…"
              className="min-w-[220px] flex-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text)]"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <section className="space-y-3" aria-label="Semesters list">
            {!filteredSemesters.length && (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 text-sm text-[var(--text-2)]">
                {data.semesters.length === 0
                  ? 'No managed semesters created yet. Click "New semester" to create Semester 1, Semester 2, or future academic sessions.'
                  : 'No semesters match the current filter.'}
              </div>
            )}

            {filteredSemesters.map((semester) => {
              const assignedIds = assignmentsBySemester.get(semester.id) ?? [];
              const assignedSubjects = assignedIds
                .map((id) => subjectMap.get(id))
                .filter((item): item is LearningSubject => Boolean(item));
              const totalChapters = assignedSubjects.reduce(
                (sum, subject) => sum + (data.statsBySubject[subject.id]?.chapters ?? 0),
                0,
              );
              const totalResources = assignedSubjects.reduce(
                (sum, subject) => sum + (data.statsBySubject[subject.id]?.resources ?? 0),
                0,
              );
              const isManaging = managingId === semester.id;
              const availableToAdd = data.subjects.filter((subject) => !draftOrder.includes(subject.id));

              return (
                <article
                  key={semester.id}
                  className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-[var(--text)]">
                          {formatSemesterLabel(semester)}
                        </h2>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase ${statusBadge[semester.status]}`}
                        >
                          {semester.status}
                        </span>
                        {semester.is_current && (
                          <span className="rounded-full border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--accent-text)]">
                            Current
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-2)]">
                        Semester #{semester.semester_number} · Order {semester.sort_order} ·{' '}
                        {assignedSubjects.length} {assignedSubjects.length === 1 ? 'subject' : 'subjects'} ·{' '}
                        {totalChapters} chapters · {totalResources} resources
                      </p>
                      {semester.description && (
                        <p className="text-xs text-[var(--text-2)]">{semester.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {semester.status === 'published' && (
                        <button
                          type="button"
                          className={semester.is_current ? buttonClass : primaryClass}
                          disabled={busy}
                          onClick={() => activateLatest(semester)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {semester.is_current ? 'Re-sync Current' : 'Make Current'}
                        </button>
                      )}
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={busy}
                        onClick={() => openAssign(semester.id)}
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        {isManaging ? 'Close subjects' : 'Subjects & order'}
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={busy}
                        onClick={() => openEdit(semester)}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      {semester.status !== 'published' && (
                        <button
                          type="button"
                          className={primaryClass}
                          disabled={busy}
                          onClick={() => void changeStatus(semester, 'published')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {semester.status === 'archived' ? 'Restore & publish' : 'Publish'}
                        </button>
                      )}
                      {semester.status === 'published' && (
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={busy}
                          onClick={() => void changeStatus(semester, 'archived')}
                        >
                          <Archive className="h-3.5 w-3.5" />
                          Archive
                        </button>
                      )}
                      {semester.status === 'archived' && (
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={busy}
                          onClick={() => void changeStatus(semester, 'draft')}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore to draft
                        </button>
                      )}
                      <button
                        type="button"
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] transition hover:opacity-90 disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void deleteSemester(semester)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </div>

                  {!isManaging && assignedSubjects.length > 0 && (
                    <div className="flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
                      {assignedSubjects.map((subject, idx) => (
                        <span
                          key={subject.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-xs"
                        >
                          <span className="font-mono text-xs text-[var(--text-2)]">{idx + 1}.</span>
                          <span className="font-semibold text-[var(--accent-text)]">{subject.code}</span>
                          <span>{subject.name}</span>
                          <span className="text-xs text-[var(--text-2)]">
                            ({data.statsBySubject[subject.id]?.resources ?? 0} files)
                          </span>
                        </span>
                      ))}
                    </div>
                  )}

                  {isManaging && (
                    <div className="space-y-4 border-t border-[var(--line)] pt-4">
                      <div className="grid gap-4 lg:grid-cols-2">
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">
                            Assigned Subjects (Display Order)
                          </h3>
                          {draftOrder.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-[var(--line)] p-3 text-xs text-[var(--text-2)]">
                              No subjects assigned to this semester yet. Select subjects from the right to link them without duplicating files.
                            </p>
                          ) : (
                            <ul className="space-y-2">
                              {draftOrder.map((subjectId, index) => {
                                const subject = subjectMap.get(subjectId);
                                if (!subject) return null;
                                const stats = data.statsBySubject[subject.id] ?? { chapters: 0, resources: 0 };
                                return (
                                  <li
                                    key={subject.id}
                                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-semibold text-[var(--text)]">
                                        {index + 1}. {subject.name}{' '}
                                        <span className="font-mono text-xs text-[var(--accent-text)]">({subject.code})</span>
                                      </div>
                                      <div className="text-xs text-[var(--text-2)]">
                                        {stats.chapters} chapters · {stats.resources} resources · {subject.status}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        aria-label={`Move ${subject.name} up`}
                                        disabled={index === 0}
                                        className="rounded border border-[var(--line)] p-1.5 hover:border-[var(--accent)] disabled:opacity-30"
                                        onClick={() => moveSubject(index, -1)}
                                      >
                                        <ArrowUp className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Move ${subject.name} down`}
                                        disabled={index === draftOrder.length - 1}
                                        className="rounded border border-[var(--line)] p-1.5 hover:border-[var(--accent)] disabled:opacity-30"
                                        onClick={() => moveSubject(index, 1)}
                                      >
                                        <ArrowDown className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label={`Unassign ${subject.name}`}
                                        className="rounded border border-[var(--line)] p-1.5 text-[var(--danger)] hover:border-[var(--danger)]"
                                        onClick={() =>
                                          setDraftOrder((current) => current.filter((id) => id !== subject.id))
                                        }
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>

                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--accent-text)]">
                            Available Subjects to Assign / Reuse
                          </h3>
                          <p className="text-xs text-[var(--text-2)]">
                            Linking a subject reuses its existing chapters, syllabus, and Notes Vault files without creating copies.
                          </p>
                          {availableToAdd.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-[var(--line)] p-3 text-xs text-[var(--text-2)]">
                              All existing subjects are already assigned to this semester.
                            </p>
                          ) : (
                            <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                              {availableToAdd.map((subject) => {
                                const stats = data.statsBySubject[subject.id] ?? { chapters: 0, resources: 0 };
                                return (
                                  <li
                                    key={subject.id}
                                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-medium text-[var(--text)]">
                                        {subject.name}{' '}
                                        <span className="font-mono text-xs text-[var(--text-2)]">({subject.code})</span>
                                      </div>
                                      <div className="text-xs text-[var(--text-2)]">
                                        Legacy Sem {subject.semester} · {stats.chapters} chapters · {stats.resources} resources
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      className={buttonClass}
                                      onClick={() => setDraftOrder((current) => [...current, subject.id])}
                                    >
                                      <Plus className="h-3.5 w-3.5" />
                                      Assign
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={primaryClass}
                          disabled={busy}
                          onClick={() => void saveAssignments(semester.id)}
                        >
                          <Save className="h-3.5 w-3.5" />
                          Save subject assignments
                        </button>
                        <button
                          type="button"
                          className={buttonClass}
                          disabled={busy}
                          onClick={() => setManagingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </section>

          {unassignedPublishedSubjects.length > 0 && (
            <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
              <h2 className="text-sm font-bold text-[var(--text)]">
                Published Subjects Not Yet Linked to a Published Semester ({unassignedPublishedSubjects.length})
              </h2>
              <p className="mt-1 text-xs text-[var(--text-2)]">
                These subjects remain visible to students under “All semesters” and “Unassigned subjects” so no existing notes or links are hidden.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {unassignedPublishedSubjects.map((subject) => (
                  <span
                    key={subject.id}
                    className="rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--text-2)]"
                  >
                    <strong className="text-[var(--accent-text)]">{subject.code}</strong> · {subject.name} (Legacy Sem {subject.semester})
                  </span>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {rolloutTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rollout-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl">
            <h2 id="rollout-modal-title" className="text-base font-bold text-[var(--text)]">
              Make {formatSemesterLabel(rolloutTarget.semester)} current?
            </h2>
            <p className="text-sm text-[var(--text-2)]">
              All students in this batch move to it — they can switch back. Effective: now / on a date.
            </p>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 font-medium text-[var(--text)]">
                <input
                  type="radio"
                  name="rollout-mode"
                  checked={rolloutTarget.mode === 'now'}
                  onChange={() => setRolloutTarget({ ...rolloutTarget, mode: 'now' })}
                />
                Effective now (move students on approval check / immediately)
              </label>
              <label className="flex items-center gap-2 font-medium text-[var(--text)]">
                <input
                  type="radio"
                  name="rollout-mode"
                  checked={rolloutTarget.mode === 'scheduled'}
                  onChange={() => setRolloutTarget({ ...rolloutTarget, mode: 'scheduled' })}
                />
                Effective on a scheduled date
              </label>
              {rolloutTarget.mode === 'scheduled' && (
                <input
                  type="datetime-local"
                  aria-label="Rollout effective date and time"
                  className={inputClass}
                  value={rolloutTarget.effectiveAt}
                  onChange={(e) =>
                    setRolloutTarget({ ...rolloutTarget, effectiveAt: e.target.value })
                  }
                />
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                className={buttonClass}
                onClick={() => setRolloutTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                className={primaryClass}
                onClick={() => void confirmRollout()}
              >
                {busy ? 'Applying…' : 'Confirm rollout'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
