'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { Plus, RefreshCw, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  allowedMaterialFormat,
  isMaterialCategory,
  materialFormat,
  materialLabels,
} from '@/lib/learning/materials.mjs';
import type {
  Chapter,
  LearningResource,
  LearningSubject,
  MaterialCategory,
  Publication,
} from '@/lib/learning/types';
import { DocumentViewer } from './LazyDocumentViewer';
import { AdminActivitySection } from '@/components/admin/AdminActivitySection';
import { useAdminSemester } from '@/components/admin/AdminSemesterContext';
import { learningRequest } from './use-learning';

type Permission = {
  approved: boolean;
  download: boolean;
  attribution: string;
  statement: string;
};
type Version = {
  id: string;
  resource_id: string;
  status: string;
  mime_type: string;
  permission: Permission | null;
  publish_requested: boolean;
  warnings: string;
};
type ManagerData = {
  subjects: LearningSubject[];
  units: Chapter[];
  resources: LearningResource[];
  resource_versions: Version[];
  resource_jobs: {
    version_id: string;
    status: string;
    error: string;
    lease_expires_at: string | null;
  }[];
  worker_heartbeats: { last_seen_at: string; supported_mimes: string[] }[];
  processing_limits: { maxUploadMb: number }[];
  ai_config: { isConfigured: boolean; model: string }[];
  worker_dispatch_configured?: boolean;
};
type Upload = {
  id: string;
  file: File;
  title: string;
  category: MaterialCategory;
  permission: Permission;
  isAiEnabled: boolean;
  state: 'selected' | 'uploading' | 'saved' | 'error';
  message: string;
};
type Ticket = {
  resourceId: string;
  versionId: string;
  status: string;
  publishRequested: boolean;
  path: string;
  token: string;
  mimeType: string;
};

const endpoint = '/api/admin/resources/materials';
const categories = Object.keys(materialLabels) as MaterialCategory[];
const panel = 'rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4';
const field =
  'min-w-0 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]';
const button =
  'inline-flex items-center gap-1.5 rounded-lg border border-[var(--line-strong)] px-3 py-1.5 text-xs hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50';
const primary = `${button} border-transparent bg-[var(--accent)] font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]`;
const muted = 'text-xs text-[var(--text-2)]';
const publicationLabels: Record<Publication, string> = {
  published: 'Published',
  draft: 'Draft',
  archived: 'Archived',
};
const blankRights: Permission = {
  approved: false,
  download: false,
  attribution: '',
  statement: '',
};
const request = (method: string, value: object) =>
  learningRequest(endpoint, { method, body: JSON.stringify(value) });
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'The request failed. Please retry.';

function PermissionFields({
  value,
  category,
  change,
  disabled,
}: {
  value: Permission;
  category: string;
  change: (value: Permission) => void;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="space-y-2 text-xs">
      <legend className="sr-only">Publication permission</legend>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={value.approved}
          className="mt-0.5 accent-[var(--accent)]"
          onChange={(event) =>
            change({
              ...value,
              approved: event.target.checked,
              download: event.target.checked && value.download,
            })
          }
        />
        I have permission to share this file on LOCKD.IN
      </label>
      {category === 'professor' && value.approved && (
        <>
          <label className="block space-y-1">
            <span>Professor or source name</span>
            <input
              className={field}
              maxLength={240}
              value={value.attribution}
              onChange={(event) =>
                change({ ...value, attribution: event.target.value })
              }
            />
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5 accent-[var(--accent)]"
              checked={value.download}
              onChange={(event) =>
                change({ ...value, download: event.target.checked })
              }
            />
            I have permission to let students download this original
          </label>
        </>
      )}
    </fieldset>
  );
}

function PlacementFields({
  data,
  subject,
  chapter,
  onSubject,
  onChapter,
  disabled,
}: {
  data: ManagerData;
  subject: string;
  chapter: string;
  onSubject: (value: string) => void;
  onChapter: (value: string) => void;
  disabled: boolean;
}) {
  const { matchesSubject } = useAdminSemester();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm">
        <span>Subject</span>
        <select
          aria-label="Subject"
          className={field}
          value={subject}
          disabled={disabled}
          onChange={(event) => onSubject(event.target.value)}
        >
          <option value="">Select subject</option>
          {data.subjects
            .filter((item) => matchesSubject(item.id, item.semester))
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
        </select>
      </label>
      <label className="space-y-1 text-sm">
        <span>Chapter</span>
        <select
          aria-label="Chapter"
          className={field}
          value={chapter}
          disabled={disabled || !subject}
          onChange={(event) => onChapter(event.target.value)}
        >
          <option value="">Select chapter</option>
          {data.units
            .filter((item) => item.subject_id === subject)
            .sort(
              (a, b) =>
                a.sort_order - b.sort_order || a.unit_number - b.unit_number,
            )
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.display_label?.trim() || item.unit_number} · {item.name}
                {item.status !== 'published' && ` (${item.status})`}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}

function EditMaterial({
  resource,
  version,
  data,
  publish,
  busy,
  cancel,
  save,
  addMoreNotes,
}: {
  resource: LearningResource;
  version?: Version;
  data: ManagerData;
  publish: boolean;
  busy: boolean;
  cancel: () => void;
  save: (value: object) => void;
  addMoreNotes?: () => void;
}) {
  const [title, setTitle] = useState(resource.title);
  const [subject, setSubject] = useState(resource.subject_id);
  const [chapter, setChapter] = useState(resource.unit_id || '');
  const [category, setCategory] = useState(resource.category);
  const [description, setDescription] = useState(resource.description);
  const [isAiEnabled, setIsAiEnabled] = useState(resource.is_ai_enabled);
  const [downloadEnabled, setDownloadEnabled] = useState(resource.download_enabled !== false);
  const [permission, setPermission] = useState<Permission>(
    version?.permission || {
      approved: resource.distribution_approved,
      attribution: resource.source_attribution,
      statement: resource.distribution_permission,
      download: false,
    },
  );
  const pending = Boolean(resource.pending_version_id);
  function submit(event: FormEvent) {
    event.preventDefault();
    save({
      resourceId: resource.id,
      title,
      subjectId: subject,
      chapterId: chapter,
      category,
      description,
      isAiEnabled,
      downloadEnabled,
      ...(publish ? { status: 'published' } : {}),
      ...(version || resource.file_kind === 'link' ? { permission } : {}),
    });
  }
  return (
    <form
      onSubmit={submit}
      className="mt-4 space-y-3 border-t border-[var(--line)] pt-4"
    >
      <label className="block space-y-1 text-sm">
        <span>File title</span>
        <input
          className={field}
          value={title}
          required
          maxLength={240}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <PlacementFields
        data={data}
        subject={subject}
        chapter={chapter}
        disabled={busy || pending}
        onSubject={(value) => {
          setSubject(value);
          setChapter('');
        }}
        onChapter={setChapter}
      />
      <label className="block space-y-1 text-sm">
        <span>Note category</span>
        <select
          className={field}
          value={category}
          disabled={busy || pending}
          onChange={(event) => {
            setCategory(event.target.value as LearningResource['category']);
            setPermission((previous) => ({ ...previous, download: false }));
          }}
        >
          {!isMaterialCategory(resource.category) && (
            <option value={resource.category}>
              Existing category ({resource.category})
            </option>
          )}
          {categories.map((value) => (
            <option key={value} value={value}>
              {materialLabels[value]}
            </option>
          ))}
        </select>
      </label>
      {(version || resource.file_kind === 'link') && (
        <PermissionFields
          value={permission}
          category={category}
          change={setPermission}
          disabled={busy}
        />
      )}
      <label className="flex min-h-10 items-center gap-2 text-sm text-[var(--text)]">
        <input
          type="checkbox"
          checked={downloadEnabled}
          disabled={busy}
          onChange={(e) => setDownloadEnabled(e.target.checked)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        <span>Downloadable by entitled students (with LOCKD.IN brand stamp)</span>
      </label>
      <details className={muted}>
        <summary className="cursor-pointer">Advanced Settings</summary>
        <div className="mt-2 space-y-2">
          <label className="block space-y-1">
            <span>Description</span>
            <textarea
              className={field}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span>Permission details</span>
            <textarea
              className={field}
              value={permission.statement}
              onChange={(event) =>
                setPermission({ ...permission, statement: event.target.value })
              }
            />
          </label>
          {category !== 'professor' && (
            <label className="block space-y-1">
              <span>Source attribution</span>
              <input
                className={field}
                value={permission.attribution}
                onChange={(event) =>
                  setPermission({
                    ...permission,
                    attribution: event.target.value,
                  })
                }
              />
            </label>
          )}
          <label className="flex gap-2">
            <input
              type="checkbox"
              checked={isAiEnabled}
              onChange={(event) => setIsAiEnabled(event.target.checked)}
            />
            Include in AI Study Companion
          </label>
        </div>
      </details>
      {addMoreNotes && (() => {
        const present = new Set(
          data.resources
            .filter(
              (item) =>
                item.subject_id === subject &&
                (item.unit_id || '') === chapter &&
                item.status !== 'archived',
            )
            .map((item) => item.category),
        );
        const missing = categories.filter((c) => !present.has(c));
        return missing.length ? (
          <p className={muted}>
            Not yet added in this chapter:{' '}
            {missing.map((c) => materialLabels[c]).join(', ')}
          </p>
        ) : null;
      })()}
      <div className="flex flex-wrap gap-2">
        <button className={primary} disabled={busy}>
          {publish ? 'Publish' : 'Save changes'}
        </button>
        {addMoreNotes && (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={addMoreNotes}
          >
            <Plus size={13} /> Add other notes to this chapter
          </button>
        )}
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={cancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function MaterialManager() {
  const { matchesSubject, selectedSemester } = useAdminSemester();
  const [data, setData] = useState<ManagerData | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const [target, setTarget] = useState<'new' | LearningResource | null>(null);
  const [subject, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [intent, setIntent] = useState<boolean | null>(null);
  const [edit, setEdit] = useState<{ id: string; publish: boolean } | null>(
    null,
  );
  const [viewer, setViewer] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [publication, setPublication] = useState<Publication | 'all'>('all');
  // After a semester switch, a new upload must not go to a subject of the old semester.
  const pickedSubject = data?.subjects.find((item) => item.id === subject);
  if (target === 'new' && !busy && pickedSubject && !matchesSubject(pickedSubject.id, pickedSubject.semester)) {
    setSubject('');
    setChapter('');
  }

  const reload = useCallback(async () => {
    setData(await learningRequest('/api/admin/learning'));
    setNow(Date.now());
  }, []);
  useEffect(() => {
    const refresh = () =>
      void reload().catch((failure) => setError(errorText(failure)));
    refresh();
    const interval = setInterval(refresh, 12000);
    return () => clearInterval(interval);
  }, [reload]);

  async function operation(work: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
      await reload();
      return true;
    } catch (failure) {
      setError(errorText(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }
  function begin(
    resource: 'new' | LearningResource,
    initial?: { subjectId?: string; chapterId?: string | null },
  ) {
    setTarget(resource);
    setSubject(
      resource === 'new' ? initial?.subjectId || '' : resource.subject_id,
    );
    setChapter(
      resource === 'new' ? initial?.chapterId || '' : resource.unit_id || '',
    );
    setUploads([]);
    setIntent(null);
    setError('');
    setMessage('');
  }
  function updateUpload(id: string, patch: Partial<Upload>) {
    setUploads((previous) =>
      previous.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    );
  }
  function addFiles(files: FileList | null, category: MaterialCategory) {
    if (!files?.length) return;
    const picked = Array.from(files).map(
      (file): Upload => ({
        id: crypto.randomUUID(),
        file,
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 240),
        category,
        permission: { ...blankRights },
        isAiEnabled: true,
        state: 'selected',
        message: '',
      }),
    );
    setUploads((previous) =>
      target === 'new' ? [...previous, ...picked] : picked.slice(0, 1),
    );
  }
  async function saveUploads(publish: boolean) {
    setError('');
    setMessage('');
    if (!subject) {
      setError('Select a subject.');
      return;
    }
    if (!chapter) {
      setError('Select a chapter.');
      return;
    }
    if (
      intent === null &&
      publish &&
      (target === 'new' || target?.status !== 'published') &&
      (data?.subjects.find((item) => item.id === subject)?.status !==
        'published' ||
        data.units.find((item) => item.id === chapter)?.status !== 'published')
    ) {
      setError(
        'Publish the subject and chapter first, or save these files as drafts.',
      );
      return;
    }
    const remaining = uploads.filter((entry) => entry.state !== 'saved');
    if (!remaining.length) {
      setError('Upload at least one file.');
      return;
    }
    const maxMb = data?.processing_limits[0]?.maxUploadMb || 50;
    if (intent === null) {
      const issues = remaining.map((entry) => {
        const kind = materialFormat(entry.file.name);
        if (!kind || !allowedMaterialFormat(entry.category, kind))
          return 'Choose a supported file type for this category.';
        if (!entry.file.size || entry.file.size > maxMb * 1024 * 1024)
          return `Choose a nonempty file up to ${maxMb} MB.`;
        if (!entry.title.trim()) return 'Enter a file title.';
        if (publish && !entry.permission.approved)
          return 'Confirm publication permission.';
        if (
          publish &&
          entry.category === 'professor' &&
          !entry.permission.attribution.trim()
        )
          return 'Enter the professor or source name.';
        return '';
      });
      if (issues.some(Boolean)) {
        remaining.forEach((entry, index) =>
          updateUpload(entry.id, {
            state: issues[index] ? 'error' : 'selected',
            message: issues[index],
          }),
        );
        return;
      }
    }
    setIntent(publish);
    setBusy(true);
    let saved = 0;
    try {
      const storage = createClient().storage.from('learning-originals');
      for (const entry of remaining) {
        updateUpload(entry.id, { state: 'uploading', message: 'Saving…' });
        try {
          const ticket: Ticket = await request('POST', {
            versionId: entry.id,
            resourceId: target && target !== 'new' ? target.id : undefined,
            title: entry.title,
            category: entry.category,
            subjectId: subject,
            chapterId: chapter,
            semesterId:
              selectedSemester !== 'all' && selectedSemester !== 'unassigned'
                ? selectedSemester
                : undefined,
            fileName: entry.file.name,
            fileSize: entry.file.size,
            permission: entry.permission,
            isAiEnabled: entry.isAiEnabled,
            publish,
          });
          if (ticket.status === 'uploading') {
            const { error: uploadError } = await storage.uploadToSignedUrl(
              ticket.path,
              ticket.token,
              entry.file,
              { contentType: ticket.mimeType },
            );
            if (uploadError) {
              // A successful upload can outlive a lost browser response. Confirm the stored object before retrying.
              try {
                await learningRequest(
                  `/api/admin/resources/${ticket.resourceId}/complete-upload`,
                  {
                    method: 'POST',
                    body: JSON.stringify({ versionId: ticket.versionId }),
                  },
                );
              } catch {
                throw new Error('File upload failed. Retry this file.');
              }
            }
          }
          if (ticket.status === 'uploading' || ticket.status === 'uploaded') {
            await learningRequest(
              `/api/admin/resources/${ticket.resourceId}/complete-upload`,
              {
                method: 'POST',
                body: JSON.stringify({ versionId: ticket.versionId }),
              },
            );
          }
          updateUpload(entry.id, {
            state: 'saved',
            message:
              ticket.status === 'failed'
                ? 'Saved · retry processing in the manager'
                : ticket.status === 'ready'
                  ? 'File ready'
                  : publish
                    ? 'Queued for publication'
                    : 'Draft saved · queued for processing',
          });
          saved++;
        } catch (failure) {
          updateUpload(entry.id, {
            state: 'error',
            message: errorText(failure),
          });
        }
      }
      if (saved)
        setMessage(
          `${saved} ${saved === 1 ? 'file' : 'files'} saved. Follow processing below.`,
        );
      if (saved < remaining.length)
        setError('Some files could not be saved. Retry the affected files.');
      await reload();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const workers =
    data?.worker_heartbeats.filter(
      (worker) => now - Date.parse(worker.last_seen_at) < 45000,
    ) || [];
  const ai = data?.ai_config[0];
  const versionById = new Map(
    data?.resource_versions.map((version) => [version.id, version]),
  );
  const subjectById = new Map(data?.subjects.map(item => [item.id, item]));
  const chapterById = new Map(data?.units.map(item => [item.id, item]));
  const searchTerm = search.trim().toLowerCase();
  const materialsBySubject = new Map<string, LearningResource[]>();
  for (const resource of data?.resources ?? []) {
    if (publication !== 'all' && resource.status !== publication) continue;
    const subject = subjectById.get(resource.subject_id);
    if (subject && !matchesSubject(subject.id, subject.semester)) continue;
    const chapter = chapterById.get(resource.unit_id ?? '');
    if (![resource.title, chapter?.name, subject?.name, subject?.code]
      .some(value => value?.toLowerCase().includes(searchTerm))) continue;
    const groupId = subject?.id ?? 'unassigned';
    const group = materialsBySubject.get(groupId) ?? [];
    group.push(resource);
    materialsBySubject.set(groupId, group);
  }
  const materialGroups = [...materialsBySubject.entries()].sort(([left], [right]) =>
    (subjectById.get(left)?.sort_order ?? Infinity) - (subjectById.get(right)?.sort_order ?? Infinity),
  );
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Resources &amp; processing</h1>
          <p className={`mt-1 ${muted}`}>
            Worker{' '}
            {workers.length
              ? 'online (auto-processes uploads)'
              : data?.worker_dispatch_configured
                ? 'ready (auto-starts on upload)'
                : 'offline'}{' '}
            · Gemini {ai?.isConfigured ? 'key configured' : 'not configured'}
          </p>
        </div>
        <div className="flex gap-2">
          {(data?.worker_dispatch_configured || workers.length > 0) && (
            <button
              className={button}
              disabled={busy}
              onClick={() =>
                void operation(async () => {
                  const result = (await learningRequest('/api/admin/learning', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'process-queue' }),
                  })) as { dispatched?: boolean };
                  setMessage(
                    result.dispatched
                      ? 'Worker processing started. Refresh in 10–20 seconds to see processed files.'
                      : 'Worker is already polling automatically; refresh in 10–20 seconds.',
                  );
                  await reload();
                })
              }
            >
              Process queue now
            </button>
          )}
          <button
            className={button}
            disabled={busy}
            onClick={() => void operation(reload)}
          >
            <RefreshCw size={13} /> Refresh
          </button>
          {!target && (
            <button
              className={primary}
              disabled={busy || !data}
              onClick={() => begin('new')}
            >
              <Plus size={14} /> Add Chapter Materials
            </button>
          )}
        </div>
      </header>
      <AdminActivitySection
        title="Notes & Materials Usage"
        subtitle="Views and watermarked downloads across Notes Vault, Syllabus, and Study Materials."
        features={['notes_vault_view', 'notes_download']}
        compact
      />
      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-[var(--accent-text)]">
          {message}
        </p>
      )}
      {!data && !error && (
        <Shimmer label="Loading materials…" rows={5} />
      )}
      {target && data && (
        <section
          className={`${panel} space-y-4`}
          aria-labelledby="add-materials-heading"
        >
          <h2 id="add-materials-heading" className="font-semibold">
            {target === 'new'
              ? 'Add Chapter Materials'
              : `Replace ${target.title}`}
          </h2>
          <PlacementFields
            data={data}
            subject={subject}
            chapter={chapter}
            disabled={busy || intent !== null || target !== 'new'}
            onSubject={(value) => {
              setSubject(value);
              setChapter('');
            }}
            onChapter={setChapter}
          />
          <div className="grid gap-3 lg:grid-cols-2">
            {categories
              .filter(
                (category) => target === 'new' || target.category === category,
              )
              .map((category) => {
                const entries = uploads.filter(
                  (entry) => entry.category === category,
                );
                const accept =
                  category === 'premium_lockdin'
                    ? '.pdf,.ppt,.pptx,.jpg,.jpeg,.png'
                    : '.pdf,.ppt,.pptx';
                return (
                  <section
                    key={category}
                    className="space-y-2 rounded-lg bg-[var(--surface-2)] p-3"
                  >
                    <h3 className="text-sm font-medium text-[var(--accent-text)]">
                      {materialLabels[category]}
                    </h3>
                    <p className={muted}>
                      {category === 'premium_lockdin'
                        ? 'PDF, PPT, PPTX, JPEG or PNG'
                        : 'PDF, PPT or PPTX'}
                    </p>
                    {entries.map((entry) => (
                      <div
                        key={entry.id}
                        className="space-y-2 rounded-lg border border-[var(--line)] p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className={`${muted} min-w-0 break-all`}>
                            {entry.file.name} ·{' '}
                            {(entry.file.size / 1024 / 1024).toFixed(2)} MB
                          </span>
                          {intent === null && (
                            <button
                              aria-label={`Remove ${entry.file.name}`}
                              onClick={() =>
                                setUploads((previous) =>
                                  previous.filter(
                                    (item) => item.id !== entry.id,
                                  ),
                                )
                              }
                            >
                              <X size={15} />
                            </button>
                          )}
                        </div>
                        <label className="block space-y-1 text-xs">
                          <span>File title</span>
                          <input
                            className={field}
                            value={entry.title}
                            maxLength={240}
                            disabled={
                              busy || intent !== null || target !== 'new'
                            }
                            onChange={(event) =>
                              updateUpload(entry.id, {
                                title: event.target.value,
                              })
                            }
                          />
                        </label>
                        <PermissionFields
                          value={entry.permission}
                          category={category}
                          disabled={busy || intent !== null}
                          change={(permission) =>
                            updateUpload(entry.id, { permission })
                          }
                        />
                        <details className={muted}>
                          <summary className="cursor-pointer">
                            Advanced Settings
                          </summary>
                          <div className="mt-2 space-y-2">
                            <label className="block space-y-1">
                              <span>Permission details</span>
                              <textarea
                                className={field}
                                disabled={busy || intent !== null}
                                value={entry.permission.statement}
                                onChange={(event) =>
                                  updateUpload(entry.id, {
                                    permission: {
                                      ...entry.permission,
                                      statement: event.target.value,
                                    },
                                  })
                                }
                              />
                            </label>
                            {target === 'new' && (
                              <label className="flex gap-2">
                                <input
                                  type="checkbox"
                                  disabled={busy || intent !== null}
                                  checked={entry.isAiEnabled}
                                  onChange={(event) =>
                                    updateUpload(entry.id, {
                                      isAiEnabled: event.target.checked,
                                    })
                                  }
                                />
                                Include in AI Study Companion
                              </label>
                            )}
                          </div>
                        </details>
                        {entry.message && (
                          <p
                            role={entry.state === 'error' ? 'alert' : 'status'}
                            className={`text-xs ${entry.state === 'error' ? 'text-[var(--danger)]' : 'text-[var(--accent-text)]'}`}
                          >
                            {entry.message}
                          </p>
                        )}
                      </div>
                    ))}
                    {intent === null && (
                      <label
                        className={`${button} cursor-pointer focus-within:ring-2 focus-within:ring-[var(--accent)]`}
                      >
                        <Plus size={13} />{' '}
                        {entries.length && target === 'new'
                          ? 'Add another file'
                          : 'Choose file'}
                        <input
                          className="sr-only"
                          type="file"
                          aria-label={`Choose ${materialLabels[category]} files`}
                          accept={accept}
                          multiple={target === 'new'}
                          onChange={(event) => {
                            addFiles(event.target.files, category);
                            event.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </section>
                );
              })}
          </div>
          <div className="flex flex-wrap gap-2">
            {intent === null ? (
              <>
                <button
                  className={primary}
                  disabled={busy}
                  onClick={() => void saveUploads(true)}
                >
                  Save &amp; Publish
                </button>
                {(target === 'new' || target.status !== 'published') && (
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => void saveUploads(false)}
                  >
                    Save as Draft
                  </button>
                )}
              </>
            ) : (
              uploads.some((entry) => entry.state === 'error') && (
                <button
                  className={primary}
                  disabled={busy}
                  onClick={() => void saveUploads(intent)}
                >
                  Retry failed files
                </button>
              )
            )}
            <button
              className={button}
              disabled={busy}
              onClick={() => {
                setTarget(null);
                setUploads([]);
                setIntent(null);
              }}
            >
              {uploads.some((entry) => entry.state === 'saved')
                ? 'Done'
                : 'Cancel'}
            </button>
          </div>
        </section>
      )}
      {data && (
        <section className="space-y-4" aria-labelledby="saved-materials-title">
          <h2 id="saved-materials-title" className="text-lg font-semibold">Saved materials</h2>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="search"
              className={`${field} sm:max-w-xs`}
              aria-label="Find a saved material"
              placeholder="Search files, chapters or subjects…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <select
              aria-label="Publication status"
              className={`${field} sm:w-auto`}
              value={publication}
              onChange={(event) => setPublication(event.target.value as Publication | 'all')}
            >
              <option value="all">All statuses</option>
              {Object.entries(publicationLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          {materialGroups.map(([subjectId, materials]) => {
            const subject = subjectById.get(subjectId);
            const headingId = `saved-materials-${subjectId}`;
            return (
              <section key={subjectId} aria-labelledby={headingId} className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 sm:p-4">
                <header className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 id={headingId} className="break-words font-semibold">{subject?.name ?? 'Subject unavailable'}</h3>
                    {subject && <p className={muted}>{subject.code} · Semester {subject.semester}</p>}
                  </div>
                  <span className="rounded-full bg-[var(--blue-soft)] px-2.5 py-1 text-xs font-medium text-[var(--blue)]">
                    {materials.length} {materials.length === 1 ? 'file' : 'files'}
                  </span>
                </header>
                {materials.map((resource) => {
                  const chapter = chapterById.get(resource.unit_id ?? '');
                  const hiddenByParent = resource.status === 'published' &&
                    (subject?.status !== 'published' || (resource.unit_id && chapter?.status !== 'published'));
                  const active = versionById.get(resource.active_version_id || '');
                  const pending = versionById.get(
                    resource.pending_version_id || '',
                  );
                  const job = data.resource_jobs.find(
                    (item) => item.version_id === pending?.id,
                  );
                  const waitingForWorker =
                    pending?.status === 'queued' &&
                    !workers.some((worker) =>
                      worker.supported_mimes?.includes(pending.mime_type),
                    );
                  const retryable =
                    job?.status === 'failed' ||
                    (job?.status === 'processing' &&
                      Date.parse(job.lease_expires_at || '') < now);
                  const ready = active?.status === 'ready';
                  const action = (name: string, value = {}) =>
                    learningRequest(`/api/admin/resources/${resource.id}/${name}`, {
                      method: 'POST',
                      body: JSON.stringify(value),
                    });
                  return (
                    <article key={resource.id} className={panel}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="min-w-0 break-words text-sm font-medium">{resource.title}</h4>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${resource.status === 'published' ? 'bg-[var(--success-soft)] text-[var(--success-text)]' : 'bg-[var(--surface-2)] text-[var(--text-2)]'}`}>
                              {publicationLabels[resource.status]}
                            </span>
                          </div>
                          <p className={muted}>
                            {chapter?.name || (resource.unit_id ? 'Chapter unavailable' : 'No chapter')}{' '}
                            ·{' '}
                            {isMaterialCategory(resource.category)
                              ? materialLabels[
                                  resource.category as MaterialCategory
                                ]
                              : 'Existing material'}
                          </p>
                          {hiddenByParent && (
                            <p className="mt-1 text-xs text-[var(--warning-text)]">
                              Hidden from students · {subject?.status !== 'published' ? 'Subject is unpublished' : 'Chapter is unpublished'}
                            </p>
                          )}
                          {pending && (
                            <p className={`mt-1 ${muted}`}>
                              {pending.status === 'queued' && pending.publish_requested
                                  ? 'Queued for publication'
                                  : `File ${pending.status}`}
                              {waitingForWorker &&
                                (workers.length
                                  ? ' · Processing automatically'
                                  : data?.worker_dispatch_configured
                                    ? ' · Worker queued'
                                    : ' · Waiting for a compatible worker')}
                              {ready && ' · Previous file remains available'}
                            </p>
                          )}
                          {job?.error && (
                            <p className="mt-1 text-xs text-[var(--danger)]">
                              {job.error}
                            </p>
                          )}
                          {active?.warnings && (
                            <p className={`mt-1 ${muted}`}>
                              {active.warnings.replaceAll('_', ' ')}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            className={button}
                            disabled={busy}
                            onClick={() =>
                              setEdit({ id: resource.id, publish: false })
                            }
                          >
                            Edit
                          </button>
                          {resource.status !== 'archived' &&
                            isMaterialCategory(resource.category) && (
                              <button
                                className={button}
                                disabled={busy}
                                onClick={() => {
                                  begin(resource);
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                              >
                                {active || pending ? 'Replace file' : 'Upload file'}
                              </button>
                            )}
                          {ready && (
                            <button
                              className={button}
                              onClick={() => setViewer(resource.id)}
                            >
                              Preview
                            </button>
                          )}
                          {ready && (
                            <a
                              className={`${button} border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]`}
                              href={`/admin/guide?tab=content&resource=${encodeURIComponent(resource.id)}`}
                            >
                              Doc Guide
                            </a>
                          )}
                          {(active || pending) && (
                            <a
                              className={button}
                              href={`/api/admin/resources/${resource.id}/original`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Original
                            </a>
                          )}
                          {ready && !pending && resource.status !== 'archived' && (
                            <button
                              className={button}
                              disabled={busy}
                              onClick={() =>
                                void operation(() => action('reprocess'))
                              }
                            >
                              Reprocess
                            </button>
                          )}
                          {resource.status !== 'archived' && retryable && (
                            <button
                              className={button}
                              disabled={busy}
                              onClick={() =>
                                void operation(() =>
                                  action('retry', { versionId: pending?.id }),
                                )
                              }
                            >
                              Retry processing
                            </button>
                          )}
                          {resource.status === 'draft' &&
                            pending?.publish_requested && (
                              <button
                                className={button}
                                disabled={busy}
                                onClick={() =>
                                  void operation(() =>
                                    request('PATCH', {
                                      resourceId: resource.id,
                                      status: 'draft',
                                    }),
                                  )
                                }
                              >
                                Keep as draft
                              </button>
                            )}
                          {resource.status === 'published' ? (
                            <button
                              className={button}
                              disabled={busy}
                              onClick={() =>
                                void operation(() =>
                                  request('PATCH', {
                                    resourceId: resource.id,
                                    status: 'draft',
                                  }),
                                )
                              }
                            >
                              Unpublish
                            </button>
                          ) : (
                            (ready || resource.file_kind === 'link') && (
                              <button
                                className={button}
                                disabled={busy}
                                onClick={() =>
                                  setEdit({ id: resource.id, publish: true })
                                }
                              >
                                Publish
                              </button>
                            )
                          )}
                          {resource.status === 'archived' ? (
                            <button
                              className={button}
                              disabled={busy}
                              onClick={() =>
                                void operation(() =>
                                  request('PATCH', {
                                    resourceId: resource.id,
                                    status: 'draft',
                                  }),
                                )
                              }
                            >
                              Restore draft
                            </button>
                          ) : (
                            <button
                              className={button}
                              disabled={busy}
                              onClick={() =>
                                void operation(() =>
                                  request('PATCH', {
                                    resourceId: resource.id,
                                    status: 'archived',
                                  }),
                                )
                              }
                            >
                              Archive
                            </button>
                          )}
                          <button
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] transition hover:opacity-90 disabled:opacity-50"
                            disabled={busy}
                            onClick={() => {
                              const warning =
                                resource.status === 'published'
                                  ? 'This material is LIVE for students. Permanently delete it along with all uploaded files and AI index chunks? This cannot be undone.'
                                  : 'Permanently delete this material and its uploaded files? This cannot be undone.';
                              if (window.confirm(warning))
                                void operation(() =>
                                  request('DELETE', {
                                    resourceId: resource.id,
                                    confirmed: true,
                                  }),
                                );
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      {edit?.id === resource.id && (
                        <EditMaterial
                          key={`${resource.id}:${edit.publish}`}
                          resource={resource}
                          version={active}
                          data={data}
                          publish={edit.publish}
                          busy={busy}
                          cancel={() => setEdit(null)}
                          addMoreNotes={() => {
                            setEdit(null);
                            begin('new', {
                              subjectId: resource.subject_id,
                              chapterId: resource.unit_id,
                            });
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          save={(value) =>
                            void operation(() => request('PATCH', value)).then(
                              (ok) => {
                                if (ok) setEdit(null);
                              },
                            )
                          }
                        />
                      )}
                    </article>
                  );
                })}
              </section>
            );
          })}
          {!materialGroups.length && (
            <p role="status" className={muted}>
              {data.resources.length ? 'No materials match your search and status filters.' : 'No resources saved yet.'}
            </p>
          )}
        </section>
      )}
      {viewer && (
        <DocumentViewer
          key={viewer} resourceId={viewer}
          activeVersion={data?.resources.find(resource => resource.id === viewer && /^(ppt|pptx)$/.test(resource.file_kind))?.active_version_id ?? undefined}
          admin
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}
