'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Edit2,
  Eye,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { learningRequest } from './use-learning';
import { DocumentViewer } from './DocumentViewer';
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
  topics: {
    table: 'topics',
    title: 'Topics',
    defaults: {
      unit_id: '',
      name: '',
      description: '',
      status: 'draft',
      sort_order: 0,
    },
    fields: [
      {
        key: 'unit_id',
        label: 'Chapter',
        kind: 'select',
        table: 'units',
        required: true,
      },
      { key: 'name', label: 'Topic name', required: true },
      { key: 'description', label: 'Topic description', kind: 'textarea' },
      status,
      order,
    ],
  },
  resources: {
    table: 'resources',
    title: 'Resources & processing',
    defaults: {
      subject_id: '',
      unit_id: null,
      title: '',
      description: '',
      category: 'premium',
      file_kind: 'pdf',
      reference_url: null,
      source_attribution: '',
      distribution_permission: '',
      distribution_approved: false,
      preview_enabled: true,
      requires_subscription: true,
      is_ai_enabled: true,
      status: 'draft',
    },
    fields: [
      {
        key: 'subject_id',
        label: 'Subject',
        kind: 'select',
        table: 'subjects',
        required: true,
      },
      { key: 'unit_id', label: 'Chapter', kind: 'select', table: 'units' },
      { key: 'title', label: 'Resource title', required: true },
      { key: 'description', label: 'Description', kind: 'textarea' },
      {
        key: 'category',
        label: 'Category',
        kind: 'select',
        options: ['teacher', 'student', 'premium'],
      },
      {
        key: 'file_kind',
        label: 'File type',
        kind: 'select',
        options: ['pdf', 'pptx', 'link'],
      },
      { key: 'reference_url', label: 'External study link (links only)' },
      {
        key: 'source_attribution',
        label: 'Professor / contributor / source attribution',
      },
      {
        key: 'distribution_permission',
        label: 'Distribution approval record or licence',
        kind: 'textarea',
      },
      {
        key: 'distribution_approved',
        label: 'I have permission to distribute this material',
        kind: 'checkbox',
      },
      {
        key: 'preview_enabled',
        label: 'Enable student preview',
        kind: 'checkbox',
      },
      {
        key: 'requires_subscription',
        label: 'Require active subscription (only teacher PPTs may be free)',
        kind: 'checkbox',
      },
      {
        key: 'is_ai_enabled',
        label: 'Allow authorised AI retrieval',
        kind: 'checkbox',
      },
      status,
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
  'w-full rounded-lg border border-[#2A2C35] bg-[#111218] px-3 py-2 text-sm text-[#F1F2F4]';
const button =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-[#2A2C35] px-3 py-2 text-xs hover:bg-[#252832] disabled:opacity-40';

export function LearningManager({
  section = 'subjects',
}: {
  section?: string;
}) {
  const [entity, setEntity] = useState(section),
    [data, setData] = useState<Data>({}),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState<Row | null>(null),
    [editing, setEditing] = useState<string | null>(null),
    [viewer, setViewer] = useState<string | null>(null),
    [selectedSyllabus, setSelectedSyllabus] = useState<string | null>(null),
    [previewSyllabus, setPreviewSyllabus] = useState(false),
    [filter, setFilter] = useState('');
  const [clock, setClock] = useState(0);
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
        setClock(Date.now());
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    const timer = setInterval(() => {
      setClock(Date.now());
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
  const begin = (row?: Row) => {
    setEditing(row ? String(row.id) : null);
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
    const payload = { ...form };
    if (
      entity === 'resources' &&
      (payload.category !== 'teacher' || payload.file_kind !== 'pptx')
    )
      payload.requires_subscription = true;
    const ok = await operation(() =>
      mutate(
        entity,
        { ...payload, ...(editing ? { id: editing } : {}) },
        editing ? 'PATCH' : 'POST',
      ),
    );
    if (ok) {
      setForm(null);
      setEditing(null);
    }
  }
  async function upload(row: Row, file: File) {
    await operation(async () => {
      const ticket = await learningRequest(
        `/api/admin/resources/${row.id}/upload`,
        {
          method: 'POST',
          body: JSON.stringify({ fileName: file.name, fileSize: file.size }),
        },
      );
      const db = createClient();
      const { error } = await db.storage
        .from('learning-originals')
        .uploadToSignedUrl(ticket.path, ticket.token, file, {
          contentType: file.name.toLowerCase().endsWith('.pdf')
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        });
      if (error) throw new Error('File upload failed. Try again.');
      await learningRequest(`/api/admin/resources/${row.id}/complete-upload`, {
        method: 'POST',
        body: JSON.stringify({ versionId: ticket.versionId }),
      });
    });
  }
  const records = (data[spec.table] || [])
    .filter(
      (r) =>
        !filter ||
        `${r.name || r.title || ''} ${r.code || ''}`
          .toLowerCase()
          .includes(filter.toLowerCase()),
    )
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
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
  const latestHeartbeat = Math.max(
    0,
    ...(data.worker_heartbeats || []).map((h) =>
      Date.parse(String(h.last_seen_at)),
    ),
  );
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-1 text-[10px] uppercase tracking-wider text-[#A78BFA]">
            Admin Control Center
          </p>
          <h1 className="text-2xl font-semibold">{spec.title}</h1>
          <p className="mt-2 text-xs text-[#9B9CAA]">
            Changes are saved to Supabase. Published content updates without a
            deployment.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            className={button}
            onClick={() => void reload()}
            disabled={busy}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          <button
            className={`${button} bg-[#B6F36A] text-black`}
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
          {['subjects', 'chapters', 'topics'].map((name) => (
            <button
              key={name}
              aria-pressed={entity === name}
              className={`${button} ${entity === name ? 'text-[#B6F36A]' : ''}`}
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
          className="rounded-lg border border-[#FF826C]/30 p-3 text-sm text-[#FF826C]"
        >
          {error}
        </p>
      )}
      {loading && <p role="status">Loading records…</p>}
      {entity === 'resources' && (
        <div className="rounded-xl border border-[#2A2C35] p-4 text-xs text-[#9B9CAA]">
          <p>
            Local worker:{' '}
            <span
              className={
                clock - latestHeartbeat < 45000
                  ? 'text-[#B6F36A]'
                  : 'text-[#FF826C]'
              }
            >
              {clock - latestHeartbeat < 45000
                ? 'online'
                : 'offline / not configured'}
            </span>
            . New uploads wait safely until it runs.
          </p>
          <p className="mt-2">
            AI generation:{' '}
            {data.ai_config?.[0]?.isConfigured
              ? 'configured'
              : 'GEMINI_API_KEY is not configured'}
            . Model:{' '}
            {String(data.ai_config?.[0]?.model || 'server configuration')}.
          </p>
          <p className="mt-2">
            PDF / PPTX · Maximum {data.processing_limits?.[0]?.maxUploadMb || 50} MB · Up to {data.processing_limits?.[0]?.maxPages || 300} pages. All student resources
            are view-only; downloads are disabled by platform policy.
          </p>
        </div>
      )}
      {form && (
        <form
          onSubmit={save}
          className="rounded-xl border border-[#A78BFA]/40 bg-[#1D1F26] p-5 space-y-4"
        >
          <h2 className="font-medium">
            {editing ? 'Edit' : 'Create'} {entity}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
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
                  className={`block text-xs text-[#9B9CAA] ${field.kind === 'textarea' ? 'sm:col-span-2' : ''}`}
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
                      className="h-4 w-4 accent-[#B6F36A]"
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
              className={`${button} bg-[#B6F36A] text-black`}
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
        aria-label="Search admin records"
        placeholder="Find a record…"
        className={`${input} max-w-md`}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="space-y-3">
        {records.map((row) => {
          const version = (data.resource_versions || []).find(
            (v) => v.id === (row.pending_version_id || row.active_version_id),
          );
          const job = (data.resource_jobs || []).find(
            (j) => j.version_id === version?.id,
          );
          return (
            <article
              key={String(row.id)}
              className="rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="break-words text-sm font-medium">
                    {String(row.name || row.title)}
                  </h2>
                  <p className="mt-1 text-[11px] text-[#9B9CAA]">
                    {String(row.status || '')} {row.code ? `· ${row.code}` : ''}{' '}
                    {row.semester ? `· Semester ${row.semester}` : ''}
                    {row.subject_id
                      ? ` · ${data.subjects?.find((s) => s.id === row.subject_id)?.name || ''}`
                      : ''}
                    {row.unit_id
                      ? ` · ${data.units?.find((c) => c.id === row.unit_id)?.name || ''}`
                      : ''}
                  </p>
                  {entity === 'chapters' && (
                    <p className="mt-1 text-xs text-[#9B9CAA]">
                      Chapter {row.unit_number} · Order {row.sort_order}
                    </p>
                  )}
                  {entity === 'resources' && (
                    <p className="mt-2 text-xs text-[#9B9CAA]">
                      {row.category} · {row.file_kind} ·{' '}
                      {version ? `File: ${version.status}` : 'No file uploaded'}
                      {job ? ` · Job: ${job.status}` : ''}
                      {version?.warnings ? ` · ${version.warnings}` : ''}
                      {job?.error ? ` · ${job.error}` : ''}
                    </p>
                  )}
                  {entity === 'exam-events' && (
                    <p className="mt-2 text-xs text-[#9B9CAA]">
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
                      (entity === 'syllabi' && row.status === 'published')
                    }
                    onClick={() => begin(row)}
                  >
                    <Edit2 size={13} />
                    Edit
                  </button>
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
                  {row.status === 'draft' && (
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            'Permanently remove this unreferenced draft? Files and referenced content cannot be deleted here.',
                          )
                        )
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
                      Remove draft
                    </button>
                  )}
                  {entity === 'resources' && (
                    <>
                      {row.file_kind !== 'link' && (
                        <label className={`${button} cursor-pointer`}>
                          <Upload size={13} />
                          {row.active_version_id
                            ? 'Replace file'
                            : 'Upload file'}
                          <input
                            aria-label={`Upload file for ${row.title}`}
                            type="file"
                            accept={row.file_kind === 'pptx' ? '.pptx' : '.pdf'}
                            className="sr-only"
                            disabled={busy}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void upload(row, file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                      {row.active_version_id && (
                        <>
                          <button
                            className={button}
                            onClick={() => setViewer(String(row.id))}
                          >
                            <Eye size={13} />
                            Preview
                          </button>
                          <button
                            className={button}
                            disabled={busy}
                            onClick={() =>
                              void operation(() =>
                                learningRequest(
                                  `/api/admin/resources/${row.id}/reprocess`,
                                  { method: 'POST', body: '{}' },
                                ),
                              )
                            }
                          >
                            Reprocess original
                          </button>
                          <a
                            className={button}
                            href={`/api/admin/resources/${row.id}/original`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Admin original
                          </a>
                        </>
                      )}
                      {job &&
                        (job.status === 'failed' ||
                          (job.status === 'processing' &&
                            Date.parse(String(job.lease_expires_at)) <
                              clock)) && (
                          <button
                            className={button}
                            disabled={busy}
                            onClick={() =>
                              void operation(() =>
                                learningRequest(
                                  `/api/admin/resources/${row.id}/retry`,
                                  {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      versionId: version?.id,
                                    }),
                                  },
                                ),
                              )
                            }
                          >
                            Retry processing
                          </button>
                        )}
                    </>
                  )}
                  {entity === 'syllabi' && (
                    <>
                      <button
                        className={button}
                        onClick={() => {
                          setSelectedSyllabus(String(row.id));
                          setPreviewSyllabus(false);
                        }}
                      >
                        Topics & coverage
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
                          className={`${button} text-[#B6F36A]`}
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
                        className={`${button} text-[#B6F36A]`}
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
        })}
        {!loading && !records.length && (
          <p className="text-sm text-[#9B9CAA]">
            No records yet. Add one above.
          </p>
        )}
      </div>
      {entity === 'syllabi' && revision && (
        <section className="rounded-xl border border-[#A78BFA]/30 bg-[#1D1F26] p-5 space-y-4">
          <header className="flex flex-wrap justify-between gap-2">
            <div>
              <h2 className="font-medium">
                {String(revision.title)} — topic coverage
              </h2>
              <p className="mt-1 text-xs text-[#9B9CAA]">
                Choose individual topics. Unlisted topics are not assumed
                included. Published coverage is read-only; create a draft
                revision to change it.
              </p>
            </div>
            <button
              className={button}
              onClick={() => setPreviewSyllabus(!previewSyllabus)}
            >
              {previewSyllabus ? 'Edit coverage' : 'Preview syllabus'}
            </button>
          </header>
          {previewSyllabus ? (
            <div className="space-y-3">
              <p className="whitespace-pre-wrap text-sm">
                {String(revision.instructions || '')}
              </p>
              {items.map((i) => (
                <p key={String(i.id)} className="text-sm">
                  {i.included ? 'Included' : 'Excluded'} ·{' '}
                  {String(
                    data.topics?.find((t) => t.id === i.topic_id)?.name || '',
                  )}{' '}
                  {i.note ? `— ${i.note}` : ''}
                </p>
              ))}
              {!items.length && <p>No topics selected.</p>}
            </div>
          ) : (
            <div className="space-y-3">
              {syllabusTopics.map((topic) => {
                const item = items.find((i) => i.topic_id === topic.id);
                return (
                  <div
                    key={String(topic.id)}
                    className="rounded-lg bg-[#111218] p-3 text-xs space-y-2"
                  >
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        className="accent-[#B6F36A]"
                        checked={Boolean(item?.included)}
                        disabled={busy || revision.status !== 'draft'}
                        onChange={(e) =>
                          void syllabusTopic(topic, e.target.checked)
                        }
                      />
                      <span>
                        {String(
                          data.units?.find((c) => c.id === topic.unit_id)?.name,
                        )}{' '}
                        · {String(topic.name)}{' '}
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
                          placeholder="Topic instructions"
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
                          Save topic
                        </button>
                      </form>
                    )}
                  </div>
                );
              })}
              {!syllabusTopics.length && (
                <p className="text-sm text-[#9B9CAA]">
                  Add chapters and topics to this subject first.
                </p>
              )}
            </div>
          )}
        </section>
      )}
      {viewer && (
        <DocumentViewer
          resourceId={viewer}
          admin
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}
