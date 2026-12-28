'use client';
import { useCallback, useEffect, useState } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { Archive, Edit2, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { learningRequest } from './use-learning';
import { SyllabusDocumentEditor } from './SyllabusDocumentEditor';
import { useAdminSemester } from '@/components/admin/AdminSemesterContext';
type Value = string | number | boolean | null;
type Row = Record<string, Value>;
type Data = Record<string, Row[]>;
type Field = {
  key: string;
  label: string;
  kind?:
    | 'text'
    | 'textarea'
    | 'number'
    | 'checkbox'
    | 'select'
    | 'date'
    | 'time';
  options?: string[];
  table?: string;
  required?: boolean;
};
type Definition = {
  table: string;
  title: string;
  fields: Field[];
  defaults: Row;
};
const status: Field = {
  key: 'status',
  label: 'Publication',
  kind: 'select',
  options: ['draft', 'published', 'archived'],
};
const order: Field = {
  key: 'sort_order',
  label: 'Display order',
  kind: 'number',
};
const definitions: Record<string, Definition> = {
  subjects: {
    table: 'subjects',
    title: 'Subjects',
    defaults: {
      name: '',
      code: '',
      slug: '',
      semester: 1,
      credits: null,
      description: '',
      status: 'draft',
      sort_order: 0,
    },
    fields: [
      { key: 'name', label: 'Subject name', required: true },
      { key: 'code', label: 'Subject code', required: true },
      {
        key: 'slug',
        label: 'URL slug (lowercase-with-hyphens)',
        required: true,
      },
      { key: 'semester', label: 'Semester', kind: 'number', required: true },
      { key: 'credits', label: 'Credits (optional)', kind: 'number' },
      { key: 'description', label: 'Description', kind: 'textarea' },
      status,
      order,
    ],
  },
  chapters: {
    table: 'units',
    title: 'Chapters',
    defaults: {
      subject_id: '',
      name: '',
      unit_number: 1,
      display_label: '',
      description: '',
      status: 'draft',
      sort_order: 0,
    },
    fields: [
      {
        key: 'subject_id',
        label: 'Subject',
        kind: 'select',
        table: 'subjects',
        required: true,
      },
      { key: 'display_label', label: 'Chapter label (optional, e.g. 6 & 7)' },
      {
        key: 'unit_number',
        label: 'Chapter number',
        kind: 'number',
        required: true,
      },
      { key: 'name', label: 'Chapter name', required: true },
      { key: 'description', label: 'Topics overview', kind: 'textarea' },
      status,
      order,
    ],
  },
  syllabi: {
    table: 'syllabus_revisions',
    title: 'Syllabus revisions',
    defaults: {
      subject_id: '',
      exam_type: 'mid_sem',
      title: '',
      instructions: '',
      status: 'draft',
      sort_order: 0,
    },
    fields: [
      {
        key: 'subject_id',
        label: 'Subject',
        kind: 'select',
        table: 'subjects',
        required: true,
      },
      {
        key: 'exam_type',
        label: 'Examination',
        kind: 'select',
        options: ['mid_sem', 'end_sem'],
      },
      { key: 'title', label: 'Syllabus title', required: true },
      {
        key: 'instructions',
        label: 'Instructions and revision notes',
        kind: 'textarea',
      },
      order,
    ],
  },
  'exam-events': {
    table: 'exam_events',
    title: 'Exam calendar & countdown',
    defaults: {
      name: '',
      semester: 1,
      exam_type: 'end_sem',
      start_date: '',
      start_time: null,
      end_date: null,
      active: true,
      status: 'draft',
    },
    fields: [
      { key: 'name', label: 'Examination name', required: true },
      { key: 'semester', label: 'Semester', kind: 'number', required: true },
      {
        key: 'exam_type',
        label: 'Examination type',
        kind: 'select',
        options: ['mid_sem', 'end_sem'],
      },
      {
        key: 'start_date',
        label: 'Start date · Asia/Kolkata',
        kind: 'date',
        required: true,
      },
      {
        key: 'start_time',
        label: 'Start time · IST (leave empty if unknown)',
        kind: 'time',
      },
      { key: 'end_date', label: 'End date (optional)', kind: 'date' },
      { key: 'active', label: 'Active event', kind: 'checkbox' },
      status,
    ],
  },
};
const input =
  'w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]';
const button =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--line)] px-3 py-2 text-xs hover:bg-[var(--surface-3)] disabled:opacity-40';

export function LearningManager({
  section = 'subjects',
}: {
  section?: string;
}) {
  const { matchesSubject, activeSemesterNumber, selectedSemester, semesters, reloadSemesters } = useAdminSemester();
  const [entity, setEntity] = useState(section),
    [data, setData] = useState<Data>({}),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState<Row | null>(null),
    [targetSemesterId, setTargetSemesterId] = useState<string>(''),
    [bulkOpen, setBulkOpen] = useState(false),
    [bulkSemesterId, setBulkSemesterId] = useState<string>(''),
    [bulkText, setBulkText] = useState(''),
    [bulkStatus, setBulkStatus] = useState<'draft' | 'published'>('published'),
    [bulkNotice, setBulkNotice] = useState(''),
    [editing, setEditing] = useState<string | null>(null),
    [selectedSyllabus, setSelectedSyllabus] = useState<string | null>(null),
    [previewSyllabus, setPreviewSyllabus] = useState(false),
    [filter, setFilter] = useState('');
  const spec = definitions[entity] || definitions.subjects;
  const reload = useCallback(async () => {
    try {
      setData(await learningRequest('/api/admin/learning'));
      setError('');
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Management unavailable.',
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    learningRequest('/api/admin/learning', { signal: controller.signal })
      .then((value) => {
        setData(value);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    const timer = setInterval(() => {
      void reload();
    }, 15000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [reload]);
  async function operation(work: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await work();
      await reload();
      return true;
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Changes were not saved.',
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  const mutate = (
    name: string,
    payload: Record<string, unknown>,
    method = 'PATCH',
  ) =>
    learningRequest('/api/admin/learning/' + name, {
      method,
      body: JSON.stringify(payload),
    });
  const defaultAdminSemId =
    selectedSemester !== 'all' && selectedSemester !== 'unassigned'
      ? selectedSemester
      : semesters.find((s) => s.is_current)?.id ?? semesters[0]?.id ?? '';

  const begin = (row?: Row) => {
    setEditing(row ? String(row.id) : null);
    setBulkNotice('');
    if (!row && entity === 'subjects') {
      setTargetSemesterId(defaultAdminSemId);
      setForm({
        ...spec.defaults,
        semester: activeSemesterNumber ?? 1,
      });
      return;
    }
    setForm(
      row
        ? Object.fromEntries(
            Object.keys(spec.defaults).map((k) => [
              k,
              row[k] ?? spec.defaults[k],
            ]),
          )
        : { ...spec.defaults },
    );
  };
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    const payload: Record<string, unknown> = { ...form };
    if (entity === 'subjects' && !editing && targetSemesterId) {
      payload.semester_id = targetSemesterId;
    }
    const ok = await operation(async () => {
      const result = await mutate(
        entity,
        { ...payload, ...(editing ? { id: editing } : {}) },
        editing ? 'PATCH' : 'POST',
      );
      if (entity === 'subjects') {
        await reloadSemesters();
      }
      if (entity === 'syllabi' && !editing && result.record?.id) {
        setSelectedSyllabus(result.record.id);
        setPreviewSyllabus(false);
      }
    });
    if (ok) {
      setForm(null);
      setEditing(null);
    }
  }

  async function saveBulkSubjects(event: React.FormEvent) {
    event.preventDefault();
    const semId = bulkSemesterId || defaultAdminSemId;
    const lines = bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) {
      setError('Enter at least one subject line (Name | Code | Credits).');
      return;
    }
    const existingCodes = new Set(
      (data.subjects || []).map((s) => String(s.code || '').trim().toUpperCase()),
    );
    const items = lines.map((line) => {
      const parts = line.split(/[|,]/).map((p) => p.trim());
      const name = parts[0] || '';
      const code = (parts[1] || name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)).toUpperCase();
      const credits = parts[2] ? Number(parts[2]) : null;
      return { name, code, credits, status: bulkStatus };
    });
    const dupes = items.filter((item) => existingCodes.has(item.code)).map((i) => i.code);
    if (dupes.length) {
      setError(`Duplicate subject code already exists: ${dupes.join(', ')}`);
      return;
    }
    const semObj = semesters.find((s) => s.id === semId);
    let summary = '';
    const ok = await operation(async () => {
      const res = await mutate(
        'subjects',
        {
          action: 'bulk',
          semester_id: semId || null,
          semester: semObj?.semester_number ?? activeSemesterNumber ?? 1,
          subjects: items,
        },
        'POST',
      );
      await reloadSemesters();
      summary = `Created ${res.created?.length ?? 0} subject(s)${res.skipped?.length ? `, skipped ${res.skipped.length} duplicate(s)` : ''}.`;
    });
    if (ok) {
      setBulkText('');
      setBulkOpen(false);
      setBulkNotice(summary);
    }
  }
  const revision = data.syllabus_revisions?.find(
    (r) => r.id === selectedSyllabus,
  );
  const chapterIds = new Set(
    data.units
      ?.filter((c) => c.subject_id === revision?.subject_id)
      .map((c) => c.id),
  );
  const syllabusTopics = (data.topics || [])
    .filter((t) => chapterIds.has(t.unit_id))
    .sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
  const items = (data.syllabus_items || [])
    .filter((i) => i.syllabus_id === selectedSyllabus)
    .sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
  function coverageLabel(topic?: Row) {
    if (!topic) return 'Coverage entry';
    const chapter = data.units?.find(c => c.id === topic.unit_id);
    if (!chapter) return String(topic.name);
    return topic.chapter_coverage ? String(chapter.name) : `${chapter.name} · ${topic.name}`;
  }
  const search = filter.trim().toLowerCase();
  const showChapters = entity === 'chapters';
  const records = (data[spec.table] || [])
    .filter((row) => {
      if (entity === 'subjects') {
        return matchesSubject(String(row.id), Number(row.semester ?? 0));
      }
      if (row.subject_id) {
        const sub = (data.subjects || []).find((s) => s.id === row.subject_id);
        return matchesSubject(String(row.subject_id), sub ? Number(sub.semester ?? 0) : null);
      }
      if (entity === 'exam-events' && activeSemesterNumber !== null) {
        return Number(row.semester ?? 0) === activeSemesterNumber;
      }
      return true;
    })
    .filter(row => showChapters || `${row.name || row.title || ''} ${row.code || ''}`.toLowerCase().includes(search))
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
  const chapterGroups = showChapters
    ? [...(data.subjects || [])]
        .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
        .map(subject => {
          const chapters = records.filter(chapter => chapter.subject_id === subject.id);
          const subjectMatches = `${subject.name} ${subject.code}`.toLowerCase().includes(search);
          const visibleChapters = subjectMatches ? chapters : chapters.filter(chapter =>
            `${chapter.name} ${chapter.display_label || ''} ${chapter.unit_number}`.toLowerCase().includes(search),
          );
          return { subject, total: chapters.length, chapters: visibleChapters };
        })
        .filter(group => group.chapters.length > 0)
    : [];
  async function syllabusTopic(topic: Row, included: boolean) {
    const existing = items.find((i) => i.topic_id === topic.id);
    await operation(() =>
      mutate(
        'syllabus-items',
        {
          ...(existing ? { id: existing.id } : {}),
          syllabus_id: selectedSyllabus,
          topic_id: topic.id,
          included,
          note: existing?.note || '',
          sort_order: existing?.sort_order || topic.sort_order || 0,
        },
        existing ? 'PATCH' : 'POST',
      ),
    );
  }
  const RecordHeading = showChapters ? 'h3' : 'h2';
  const renderRecord = (row: Row) => (
    <article
      key={String(row.id)}
      className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <RecordHeading className="break-words text-sm font-medium">
            {String(row.name || row.title)}
          </RecordHeading>
          <p className="mt-1 text-xs text-[var(--text-2)]">
            {String(row.status || '')} {row.code ? `· ${row.code}` : ''}{' '}
            {row.semester ? `· Semester ${row.semester}` : ''}
            {!showChapters && row.subject_id
              ? ` · ${data.subjects?.find((s) => s.id === row.subject_id)?.name || ''}`
              : ''}
            {row.unit_id
              ? ` · ${data.units?.find((c) => c.id === row.unit_id)?.name || ''}`
              : ''}
          </p>
          {entity === 'chapters' && (
            <p className="mt-1 text-xs text-[var(--text-2)]">
              Chapter {String(row.display_label || '').trim() || row.unit_number} · Order {row.sort_order}
            </p>
          )}
          {entity === 'exam-events' && (
            <p className="mt-2 text-xs text-[var(--text-2)]">
              {row.start_date}
              {row.start_time
                ? ` at ${row.start_time} IST`
                : ' · Date only'}
              {row.featured ? ' · Featured countdown' : ''}
              {!row.active ? ' · Inactive' : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={button}
            disabled={
              busy ||
              (entity === 'syllabi' && row.status !== 'draft')
            }
            onClick={() => begin(row)}
          >
            <Edit2 size={13} />
            Edit
          </button>
          {entity === 'chapters' && row.status !== 'published' && (
            <button
              className={button}
              disabled={busy}
              onClick={() =>
                void operation(() =>
                  mutate(entity, { id: row.id, status: 'published' }),
                )
              }
            >
              {row.status === 'archived' ? 'Republish' : 'Publish'}
            </button>
          )}
          {row.status !== 'archived' && (
            <button
              className={button}
              disabled={busy}
              onClick={() =>
                void operation(() =>
                  mutate(entity, { id: row.id, status: 'archived' }),
                )
              }
            >
              <Archive size={13} />
              Archive
            </button>
          )}
          <button
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] transition hover:opacity-90 disabled:opacity-50"
            disabled={busy}
            onClick={() => {
              const warning =
                row.status === 'published'
                  ? 'This item is LIVE for students. Permanently delete it along with all linked chapters, topics, materials, and questions? This cannot be undone.'
                  : 'Permanently delete this item and all dependent records? This cannot be undone.';
              if (confirm(warning))
                void operation(() =>
                  mutate(
                    entity,
                    { id: row.id, confirmed: true },
                    'DELETE',
                  ),
                );
            }}
          >
            <Trash2 size={13} />
            Delete
          </button>
          {entity === 'syllabi' && (
            <>
              <button
                className={button}
                onClick={() => {
                  setSelectedSyllabus(String(row.id));
                  setPreviewSyllabus(false);
                }}
              >
                Chapter coverage
              </button>
              <button
                className={button}
                disabled={busy}
                onClick={() =>
                  void operation(() =>
                    mutate(
                      'syllabi',
                      { id: row.id, action: 'clone' },
                      'POST',
                    ),
                  )
                }
              >
                Create draft revision
              </button>
              {row.status === 'draft' && (
                <button
                  className={`${button} text-[var(--accent)]`}
                  disabled={busy}
                  onClick={() =>
                    void operation(() =>
                      mutate(
                        'syllabi',
                        { id: row.id, action: 'publish' },
                        'POST',
                      ),
                    )
                  }
                >
                  Publish reviewed syllabus
                </button>
              )}
            </>
          )}
          {entity === 'exam-events' &&
            row.status === 'published' &&
            row.active && (
              <button
                className={`${button} text-[var(--accent)]`}
                disabled={busy}
                onClick={() =>
                  void operation(() =>
                    mutate(
                      'exam-events',
                      { id: row.id, action: 'feature' },
                      'POST',
                    ),
                  )
                }
              >
                {row.featured ? 'Featured' : 'Use as countdown'}
              </button>
            )}
        </div>
      </div>
    </article>
  );
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-1 text-xs uppercase tracking-wider text-[var(--accent-text)]">
            Admin Control Center
          </p>
          <h1 className="text-2xl font-semibold">{spec.title}</h1>
          <p className="mt-2 text-xs text-[var(--text-2)]">
            Changes are saved to Supabase. Published content updates without a
            deployment.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={button}
            onClick={() => void reload()}
            disabled={busy}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          {entity === 'subjects' && (
            <button
              type="button"
              className={button}
              onClick={() => {
                setBulkSemesterId(defaultAdminSemId);
                setBulkOpen((v) => !v);
                setError('');
              }}
              disabled={busy}
            >
              <Plus size={14} />
              Bulk add subjects
            </button>
          )}
          <button
            className={`${button} bg-[var(--accent)] text-[var(--on-accent)]`}
            onClick={() => begin()}
            disabled={busy}
          >
            <Plus size={14} />
            Add{' '}
            {entity === 'exam-events'
              ? 'event'
              : entity === 'syllabi'
                ? 'syllabus'
                : entity.replace(/s$/, '')}
          </button>
        </div>
      </header>
      {section === 'subjects' && (
        <nav
          className="flex flex-wrap gap-2"
          aria-label="Curriculum management"
        >
          {['subjects', 'chapters'].map((name) => (
            <button
              key={name}
              aria-pressed={entity === name}
              className={`${button} ${entity === name ? 'text-[var(--accent)]' : ''}`}
              onClick={() => {
                setEntity(name);
                setForm(null);
                setEditing(null);
              }}
            >
              {definitions[name].title}
            </button>
          ))}
        </nav>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-[var(--danger)] p-3 text-sm text-[var(--danger)]"
        >
          {error}
        </p>
      )}
      {bulkNotice && (
        <p
          role="status"
          className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-sm text-[var(--accent-text)]"
        >
          {bulkNotice}
        </p>
      )}
      {bulkOpen && entity === 'subjects' && (
        <form
          onSubmit={saveBulkSubjects}
          className="space-y-4 rounded-xl border border-[var(--accent)] bg-[var(--surface)] p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Bulk add subjects</h2>
            <button type="button" className={button} onClick={() => setBulkOpen(false)}>
              Cancel
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs text-[var(--text-2)]">
              <span className="mb-1.5 block">Target Semester</span>
              <select
                className={input}
                value={bulkSemesterId || defaultAdminSemId}
                onChange={(e) => setBulkSemesterId(e.target.value)}
              >
                <option value="">Unlinked / legacy only</option>
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{s.is_current ? ' (Current)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-[var(--text-2)]">
              <span className="mb-1.5 block">Initial Publication</span>
              <select
                className={input}
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value as 'draft' | 'published')}
              >
                <option value="published">Published (immediately in semester)</option>
                <option value="draft">Draft</option>
              </select>
            </label>
          </div>
          <label className="block text-xs text-[var(--text-2)]">
            <span className="mb-1.5 block">
              One subject per line: Name | Code | Credits (optional)
            </span>
            <textarea
              rows={5}
              required
              className={input}
              placeholder={'Corporate Finance | FIN201 | 4\nBusiness Analytics | BUA202 | 3'}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className={`${button} bg-[var(--accent)] font-semibold text-[var(--on-accent)]`}
          >
            <Save size={14} />
            Create all subjects
          </button>
        </form>
      )}
      {loading && <Shimmer label="Loading records…" rows={5} />}
      {form && (
        <form
          onSubmit={save}
          className="rounded-xl border border-[var(--accent)] bg-[var(--surface)] p-5 space-y-4"
        >
          <h2 className="font-medium">
            {editing ? 'Edit' : 'Create'} {entity}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {entity === 'subjects' && !editing && semesters.length > 0 && (
              <label className="block text-xs text-[var(--text-2)] sm:col-span-2">
                <span className="mb-1.5 block">Target Academic Semester</span>
                <select
                  className={input}
                  value={targetSemesterId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setTargetSemesterId(nextId);
                    const matched = semesters.find((s) => s.id === nextId);
                    if (matched) {
                      setForm((cur) => (cur ? { ...cur, semester: matched.semester_number } : cur));
                    }
                  }}
                >
                  <option value="">Legacy semester number only</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}{s.is_current ? ' (Current)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {spec.fields.map((field) => {
              const value = form[field.key];
              const disabled =
                field.key === 'requires_subscription' &&
                (form.category !== 'teacher' || form.file_kind !== 'pptx');
              const options = field.table
                ? (data[field.table] || []).filter(
                    (row) =>
                      field.table !== 'units' ||
                      !form.subject_id ||
                      row.subject_id === form.subject_id,
                  )
                : [];
              return (
                <label
                  key={field.key}
                  className={`block text-xs text-[var(--text-2)] ${field.kind === 'textarea' ? 'sm:col-span-2' : ''}`}
                >
                  <span className="mb-1.5 block">
                    {field.label}
                    {field.required ? ' *' : ''}
                  </span>
                  {field.kind === 'checkbox' ? (
                    <input
                      type="checkbox"
                      disabled={disabled || busy}
                      checked={disabled ? true : Boolean(value)}
                      onChange={(e) =>
                        setForm({ ...form, [field.key]: e.target.checked })
                      }
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                  ) : field.kind === 'textarea' ? (
                    <textarea
                      rows={3}
                      className={input}
                      value={String(value || '')}
                      onChange={(e) =>
                        setForm({ ...form, [field.key]: e.target.value })
                      }
                    />
                  ) : field.kind === 'select' ? (
                    <select
                      required={field.required}
                      className={input}
                      value={String(value ?? '')}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          [field.key]: e.target.value,
                          ...(field.key === 'subject_id' && 'unit_id' in form
                            ? { unit_id: null }
                            : {}),
                        })
                      }
                    >
                      <option value="">Choose…</option>
                      {field.options?.map((o) => (
                        <option key={o} value={o}>
                          {o.replaceAll('_', ' ')}
                        </option>
                      ))}
                      {options.map((o) => (
                        <option key={String(o.id)} value={String(o.id)}>
                          {String(o.name || o.title)}
                          {o.status === 'draft' ? ' (draft)' : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required={field.required}
                      className={input}
                      type={
                        field.kind === 'number'
                          ? 'number'
                          : field.kind === 'date'
                            ? 'date'
                            : field.kind === 'time'
                              ? 'time'
                              : 'text'
                      }
                      min={field.kind === 'number' ? 0 : undefined}
                      value={String(value ?? '')}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          [field.key]:
                            field.kind === 'number'
                              ? Number(e.target.value)
                              : e.target.value,
                        })
                      }
                    />
                  )}
                </label>
              );
            })}
          </div>
          <div className="flex gap-2">
            <button
              disabled={busy}
              className={`${button} bg-[var(--accent)] text-[var(--on-accent)]`}
            >
              <Save size={14} />
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className={button}
              onClick={() => setForm(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      <input
        aria-label={showChapters ? 'Search chapters' : 'Search admin records'}
        placeholder={showChapters ? 'Search chapters or subjects…' : 'Find a record…'}
        className={`${input} max-w-md`}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="space-y-3">
        {showChapters
          ? chapterGroups.map(({ subject, total, chapters }) => (
              <section key={String(subject.id)} aria-labelledby={`chapters-${subject.id}`} className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 sm:p-4">
                <header className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 id={`chapters-${subject.id}`} className="break-words font-semibold">{subject.name}</h2>
                    <p className="text-xs text-[var(--text-2)]">{subject.code} · Semester {subject.semester}</p>
                  </div>
                  <span className="rounded-full bg-[var(--blue-soft)] px-2.5 py-1 text-xs font-medium text-[var(--blue)]">
                    {search && chapters.length !== total ? `${chapters.length} of ` : ''}{total} {total === 1 ? 'chapter' : 'chapters'}
                  </span>
                </header>
                {chapters.map(renderRecord)}
              </section>
            ))
          : records.map(renderRecord)}
        {!loading && !(showChapters ? chapterGroups.length : records.length) && (
          <p role="status" className="text-sm text-[var(--text-2)]">
            {showChapters
              ? search ? 'No chapters match your search.' : 'No chapters yet. Add one above.'
              : 'No records yet. Add one above.'}
          </p>
        )}
      </div>
      {entity === 'syllabi' && revision && (
        <section className="rounded-xl border border-[var(--accent)] bg-[var(--surface)] p-5 space-y-4">
          <header className="flex flex-wrap justify-between gap-2">
            <div>
              <h2 className="font-medium">
                {String(revision.title)} — Chapter coverage
              </h2>
              <p className="mt-1 text-xs text-[var(--text-2)]">
                Choose whole chapters or individual topics. Unlisted entries are
                not assumed included. Published coverage is read-only; create a
                draft revision to change it.
              </p>
            </div>
            <button
              className={button}
              onClick={() => setPreviewSyllabus(!previewSyllabus)}
            >
              {previewSyllabus ? 'Back to Chapter coverage' : 'Preview syllabus'}
            </button>
          </header>
          <SyllabusDocumentEditor
            key={String(revision.id)}
            id={String(revision.id)}
            draft={revision.status === 'draft' && !previewSyllabus}
            documentId={typeof revision.document_id === 'string' ? revision.document_id : undefined}
            document={typeof revision.document_name === 'string' && typeof revision.document_size === 'number'
              ? { file_name: revision.document_name, file_size: revision.document_size } : undefined}
            disabled={busy}
            reload={reload}
          />
          {previewSyllabus ? (
            <div className="space-y-3">
              <p className="whitespace-pre-wrap text-sm">
                {String(revision.instructions || '')}
              </p>
              {items.map((i) => (
                <p key={String(i.id)} className="text-sm">
                  {i.included ? 'Included' : 'Excluded'} ·{' '}
                  {coverageLabel(data.topics?.find((t) => t.id === i.topic_id))}{' '}
                  {i.note ? `— ${i.note}` : ''}
                </p>
              ))}
              {!items.length && <p>No chapter coverage selected.</p>}
            </div>
          ) : (
            <div className="space-y-3">
              {syllabusTopics.map((topic) => {
                const item = items.find((i) => i.topic_id === topic.id);
                return (
                  <div
                    key={String(topic.id)}
                    className="rounded-lg bg-[var(--bg)] p-3 text-xs space-y-2"
                  >
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        className="accent-[var(--accent)]"
                        checked={Boolean(item?.included)}
                        disabled={busy || revision.status !== 'draft'}
                        onChange={(e) =>
                          void syllabusTopic(topic, e.target.checked)
                        }
                      />
                      <span>
                        {coverageLabel(topic)}{' '}
                        {topic.status !== 'published'
                          ? '(draft topic — publish first)'
                          : ''}
                      </span>
                    </label>
                    {item && (
                      <form
                        className="flex flex-wrap gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const values = new FormData(e.currentTarget);
                          void operation(() =>
                            mutate(
                              'syllabus-items',
                              {
                                id: item.id,
                                note: String(values.get('note') || ''),
                                sort_order: Number(values.get('order')),
                              },
                              'PATCH',
                            ),
                          );
                        }}
                      >
                        <input
                          key={String(item.id) + String(item.note)}
                          name="note"
                          aria-label={`Instructions for ${topic.name}`}
                          defaultValue={String(item.note || '')}
                          placeholder="Coverage instructions"
                          className={`${input} flex-1 min-w-40`}
                          disabled={revision.status !== 'draft'}
                        />
                        <input
                          name="order"
                          aria-label={`Order for ${topic.name}`}
                          type="number"
                          defaultValue={Number(item.sort_order || 0)}
                          className={`${input} !w-20`}
                          disabled={revision.status !== 'draft'}
                        />
                        <button
                          className={button}
                          disabled={busy || revision.status !== 'draft'}
                        >
                          Save coverage
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
              {!syllabusTopics.length && (
                <p className="text-sm text-[var(--text-2)]">
                  Publish a chapter in this subject to add chapter coverage.
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
