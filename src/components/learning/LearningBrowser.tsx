'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  FileText,
  LockKeyhole,
  Sparkles,
  Swords,
} from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';
import { useMembershipTier } from '@/components/billing/MembershipIdentity';
import { useLayoutPreference } from '@/components/layout/use-layout-preference';
import { PageShell } from '@/components/layout/PageShell';
import { DocumentViewer } from './LazyDocumentViewer';
import { MaterialGroups, SubjectLibrary } from './SubjectLibrary';
import { learningRequest, invalidateLearningCache, useLearningCatalog } from './use-learning';
import { materialGroup, materialLabels } from '@/lib/learning/materials.mjs';
import {
  buildSemesterFilterOptions,
  filterSubjectsBySemester,
  subjectSemesterLabel,
} from '@/lib/learning/semesters.mjs';
import type { LearningResource, LearningTopic } from '@/lib/learning/types';

import { ReportIssue } from '@/components/experience/ReportIssue';

const emptySaved: string[] = [];
const validSaved = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= 5000 &&
  value.every((id) => typeof id === 'string');
const box = 'rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5';
const link =
  'inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface-3)]';
export function LearningBrowser({
  mode,
  slug,
  chapterId,
  initialResource,
  initialItem,
}: {
  mode: 'subjects' | 'subject' | 'chapter' | 'vault' | 'syllabus';
  slug?: string;
  chapterId?: string;
  initialResource?: string;
  initialItem?: string;
}) {
  const [viewingSemesterId, setViewingSemesterId] = useState<string | null>(null);
  const { data, error, loading, refresh } = useLearningCatalog(
    mode === 'vault' ? 'vault' : undefined,
    viewingSemesterId,
  );
  useEffect(() => {
    if (data && initialItem) document.getElementById(`resource-${initialItem}`)?.scrollIntoView({ block: 'center' });
  }, [data, initialItem]);
  const { profile } = useStudent();
  const { tier } = useMembershipTier();
  const [saved, setSaved] = useLayoutPreference(
    `lockdin.resource-bookmarks.v1.${profile.id}`,
    emptySaved,
    validSaved,
  );
  const [savedOnly, setSavedOnly] = useState(false),
    [kind, setKind] = useState('all');
  const [vaultChapter, setVaultChapter] = useState('all');
  const [semester, setSemester] = useState('all'),
    [subjectFilter, setSubjectFilter] = useState<string | null>(null),
    [search, setSearch] = useState(''),
    [examOverride, setExamOverride] = useState<string | null>(null),
    [viewer, setViewer] = useState<string | null>(initialResource || null),
    [saving, setSaving] = useState<string | null>(null),
    [saveError, setSaveError] = useState(''),
    [crossSemester, setCrossSemester] = useState<{
      slug: string;
      targetSemesterId?: string | null;
      targetSemesterNumber?: number | null;
      targetSemesterName?: string | null;
      subjectName?: string;
    } | null>(null),
    [switchingSem, setSwitchingSem] = useState(false);
  const subject = data?.subjects.find((s) => s.slug === slug),
    chapter = data?.chapters.find(
      (c) => c.id === chapterId && c.subject_id === subject?.id,
    );
  useEffect(() => {
    if (loading || !data || !slug || (mode !== 'subject' && mode !== 'chapter') || subject) {
      return;
    }
    const ctrl = new AbortController();
    fetch(`/api/student/semester?checkSlug=${encodeURIComponent(slug)}`, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!ctrl.signal.aborted) {
          setCrossSemester(json?.crossSemester ? { slug, ...json.crossSemester } : null);
        }
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [loading, data, slug, mode, subject]);
  const activeCrossSemester = !subject && slug && crossSemester?.slug === slug ? crossSemester : null;
  const effectiveSubject =
    subjectFilter ??
    (mode === 'vault' && slug
      ? data?.subjects.find((s) => s.slug === slug)?.id || 'all'
      : 'all');
  const managedSemesters = data?.semesters || [];
  const semesterLinks = data?.semesterSubjects || [];
  const semesterMenu = buildSemesterFilterOptions(data?.subjects || [], managedSemesters, semesterLinks);
  const validSemester =
    semester === 'all' || semesterMenu.options.some((option) => option.value === semester)
      ? semester
      : 'all';
  const semesterSubjects = filterSubjectsBySemester(
    data?.subjects || [],
    validSemester,
    managedSemesters,
    semesterLinks,
  );
  const subjects = semesterSubjects.filter(
    (s) => effectiveSubject === 'all' || s.id === effectiveSubject,
  );
  const subjectIds = new Set(subjects.map((s) => s.id));
  const hasMidSemSyllabus = Boolean(
    data?.syllabi.some((s) => subjectIds.has(s.subject_id) && s.exam_type === 'mid_sem'),
  );
  const hasEndSemSyllabus = Boolean(
    data?.syllabi.some((s) => subjectIds.has(s.subject_id) && s.exam_type === 'end_sem'),
  );
  const exam =
    examOverride ??
    (!hasMidSemSyllabus && hasEndSemSyllabus ? 'end_sem' : 'mid_sem');
  const progress = new Set(data?.progress || []);
  const completedChapters = new Set(data?.chapterProgress || []);
  const vaultChapters = (data?.chapters || []).filter((c) => subjectIds.has(c.subject_id));
  const effectiveChapter = vaultChapters.some((c) => c.id === vaultChapter) ? vaultChapter : 'all';
  async function saveProgress(id: string, kind: 'chapter' | 'topic', completed: boolean) {
    setSaving(id);
    setSaveError('');
    try {
      await learningRequest(`/api/student/${kind === 'chapter' ? 'chapter-progress' : 'progress'}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ completed }),
      });
      if (kind === 'chapter' || kind === 'topic') {
        window.dispatchEvent(new Event('chapter-progress-saved'));
        window.dispatchEvent(new Event('lockdin-progress-updated'));
      }
      await refresh();
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Progress was not saved.',
      );
    } finally {
      setSaving(null);
    }
  }
  const topics = (unitId: string) =>
    data?.topics.filter((t) => t.unit_id === unitId) || [];
  const topicList = (items: LearningTopic[]) => (
    <div className="space-y-2">
      {items.length ? (
        items.map((t) => (
          <label
            key={t.id}
            className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-[var(--surface-2)] p-3 text-sm"
          >
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-[var(--accent)]"
              checked={progress.has(t.id)}
              disabled={saving !== null}
              onChange={() => void saveProgress(t.id, 'topic', !progress.has(t.id))}
            />
            <span>
              <span className="text-[var(--text)]">{t.chapter_coverage ? 'Whole chapter' : t.name}</span>
              {t.description && (
                <span className="mt-1 block text-xs leading-relaxed text-[var(--text-2)]">
                  {t.description}
                </span>
              )}
            </span>
          </label>
        ))
      ) : (
        <p className="text-xs text-[var(--text-2)]">
          Topics have not been published yet.
        </p>
      )}
    </div>
  );
  const resources = (items: LearningResource[]) => (
    items.length ? (
      <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
        {items.map((r) => (
          <article
            key={r.id}
            id={`resource-${r.id}`}
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--accent-text)]">
                <FileText size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>{r.file_kind.toUpperCase()}</span>
                <span className="text-[var(--text-3)]">·</span>
                <span className="text-[var(--text-2)]">{r.downloadable ? 'Download available' : 'View only'}</span>
                {tier !== 'free' && r.accessible && r.category === 'premium_lockdin' && (
                  <span
                    aria-label="Unlocked LOCKD+ material"
                    title="Unlocked LOCKD+ material"
                    style={{ backgroundColor: 'var(--gold)' }}
                    className="inline-block h-2 w-2 rounded-full"
                  />
                )}
              </div>
              <h3 className="break-words text-base font-semibold text-[var(--text)]">{r.title}</h3>
              {r.description && (
                <p className={`line-clamp-3 text-sm text-[var(--text-2)] ${!r.accessible ? 'blur-[5px] opacity-70 select-none' : ''}`}>
                  {r.description}
                </p>
              )}
              {r.source_attribution && (
                <p className="text-xs text-[var(--text-3)]">{r.source_attribution}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {mode === 'vault' && (
                <button
                  type="button"
                  aria-label={`Save ${r.title}`}
                  aria-pressed={saved.includes(r.id)}
                  title="Save in this browser"
                  className={link}
                  onClick={() =>
                    setSaved((previous) =>
                      previous.includes(r.id)
                        ? previous.filter((id) => id !== r.id)
                        : [...previous, r.id],
                    )
                  }
                >
                  <Bookmark
                    size={14}
                    strokeWidth={1.5}
                    className={saved.includes(r.id) ? 'fill-[var(--accent)] text-[var(--accent)]' : ''}
                  />
                </button>
              )}
              {r.accessible ? (
                r.file_kind === 'link' ? (
                  <a
                    className={link}
                    href={r.reference_url || '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open study link
                  </a>
                ) : (
                  <button type="button" onClick={() => setViewer(r.id)} className={link}>
                    Preview
                  </button>
                )
              ) : (
                <Link className={link} href="/premium">
                  <LockKeyhole size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>{!data?.paid ? 'Unlock' : 'Preview unavailable'}</span>
                </Link>
              )}
              {r.downloadable && (
                <a
                  className={link}
                  href={`/api/student/resources/${encodeURIComponent(r.id)}/download`}
                >
                  Download
                </a>
              )}
              {mode === 'vault' && r.accessible && (
                <details className="relative">
                  <summary className={`${link} cursor-pointer list-none`}>More</summary>
                  <div className="mt-1 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] p-2 shadow-lg">
                    <ReportIssue context={{ page: '/vault', category: 'material', reference: r.id }} />
                  </div>
                </details>
              )}
            </div>
          </article>
        ))}
      </div>
    ) : (
      <div className={box}>
        <p className="text-sm text-[var(--text-2)]">
          {savedOnly
            ? 'No saved notes yet. Use the bookmark button on a note to save it here.'
            : 'No materials have been published in this section yet.'}
        </p>
      </div>
    )
  );
  const savedIds = new Set(saved);
  const vaultResources = (data?.resources || []).filter(
    (r) =>
      savedOnly
        ? savedIds.has(r.id)
        : subjectIds.has(r.subject_id) &&
          (kind === 'all' || materialGroup(r.category) === kind) &&
          (effectiveChapter === 'all' || r.unit_id === effectiveChapter) &&
          (!search || r.title.toLowerCase().includes(search.toLowerCase())),
  );
  return (
    <PageShell>
      <div className="space-y-5">
        {(mode === 'subject' || mode === 'chapter') && (
          <Link
            href={mode === 'chapter' ? `/subjects/${slug}` : '/subjects'}
            className="inline-flex items-center gap-2 text-xs text-[var(--text-2)]"
          >
            <ArrowLeft size={14} />
            {mode === 'chapter' ? 'Back to subject' : 'All subjects'}
          </Link>
        )}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="mb-1 text-xs uppercase tracking-wider text-[var(--accent-text)]">
              Curriculum hub
            </p>
            <h1 className="text-2xl font-semibold">
              {mode === 'vault'
                ? 'Notes Vault'
                : mode === 'syllabus'
                  ? 'Examination syllabus'
                  : mode === 'chapter'
                    ? chapter?.name || 'Chapter'
                    : mode === 'subject'
                      ? subject?.name || 'Subject'
                      : 'Subjects'}
            </h1>
            <p className="mt-2 text-xs text-[var(--text-2)]">
              {subject
                ? `${subject.code} · Semester ${subject.semester}`
                : mode === 'vault'
                  ? 'Authorised course materials, organised by subject and chapter.'
                  : 'Your subjects, chapters, official syllabus, and personal progress.'}
            </p>
          </div>
          <div className="ml-auto flex flex-wrap justify-end gap-2">
            <Link href="/subjects/syllabus" className={link}>
              Syllabus
            </Link>
            {mode === 'vault' ? (
              <button
                type="button"
                aria-pressed={savedOnly}
                className={`${link} ${savedOnly ? 'text-[var(--accent)]' : ''}`}
                onClick={() => setSavedOnly(value => !value)}
              >
                <Bookmark size={14} aria-hidden="true" className={savedOnly ? 'fill-current' : ''} />
                Saved Notes
              </button>
            ) : (
              <Link href="/vault" className={link}>
                <Archive size={13} />
                Vault
              </Link>
            )}
            {subject && (
              <>
                <Link
                  href={`/study-companion?subject=${subject.slug}${chapter ? `&chapter=${chapter.id}` : ''}`}
                  className={link}
                >
                  <Sparkles size={13} />
                  AI study
                </Link>
                <Link href={`/arena?subject=${subject.slug}`} className={link}>
                  <Swords size={13} />
                  Battle
                </Link>
                <Link href={`/quiz?subject=${subject.slug}${chapter ? `&chapter=${chapter.id}` : ''}`} className={link}>
                  Practice
                </Link>
                <Link href="/rescue-kit" className={link}>
                  Rescue Kit
                </Link>
              </>
            )}
          </div>
        </header>
        {loading && (
          <p role="status" className="text-sm text-[var(--text-2)]">
            Loading learning content…
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}{' '}
            <button className="underline" onClick={() => void refresh()}>
              Retry
            </button>
          </p>
        )}
        {saveError && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {saveError}
          </p>
        )}
        {data?.effectiveSemester?.isViewingOverride && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-4 py-2.5 text-xs">
            <span className="text-[var(--text-2)]">
              Viewing <strong className="text-[var(--text)]">{data.effectiveSemester.name || `Semester ${data.effectiveSemester.number}`}</strong> temporarily. Your active semester in Settings is unchanged.
            </span>
            <button
              type="button"
              className="font-semibold text-[var(--accent-text)] hover:underline"
              onClick={() => setViewingSemesterId(null)}
            >
              Return to My Semester
            </button>
          </div>
        )}
        {data && !savedOnly && ['subjects', 'vault', 'syllabus'].includes(mode) && (
          <div className="flex flex-wrap gap-3">
            <select
              aria-label="Viewing semester"
              value={viewingSemesterId || 'my'}
              onChange={(e) => {
                const next = e.target.value;
                setViewingSemesterId(next === 'my' ? null : next);
                setSemester('all');
                setSubjectFilter('all');
                setVaultChapter('all');
              }}
              className={link}
            >
              <option value="my">
                My Semester{!data.effectiveSemester?.isViewingOverride && data.effectiveSemester?.name ? ` (${data.effectiveSemester.name})` : ''}
              </option>
              {managedSemesters.map((s) => (
                <option key={s.id} value={s.id}>
                  Browse: {s.name}{s.is_current ? ' (Current)' : ''}
                </option>
              ))}
            </select>
            {semesterMenu.options.length > 1 && (
              <select
                aria-label="Semester"
                value={validSemester}
                onChange={(e) => {
                  const nextSemester = e.target.value;
                  setSemester(nextSemester);
                  const compatible = filterSubjectsBySemester(
                    data.subjects,
                    nextSemester,
                    managedSemesters,
                    semesterLinks,
                  );
                  if (!compatible.some((s) => s.id === effectiveSubject)) setSubjectFilter('all');
                  if (!vaultChapters.some((c) => c.id === vaultChapter && compatible.some((s) => s.id === c.subject_id))) setVaultChapter('all');
                }}
                className={link}
              >
                <option value="all">All loaded subjects</option>
                {semesterMenu.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
            {mode !== 'subjects' && (
              <select
                aria-label="Subject"
                className={`${link} max-w-full`}
                value={effectiveSubject}
                onChange={(e) => {
                  const next = e.target.value;
                  setSubjectFilter(next);
                  if (next !== 'all' && !data.chapters.some((c) => c.id === vaultChapter && c.subject_id === next)) setVaultChapter('all');
                }}
              >
                <option value="all">All subjects</option>
                {semesterSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            {mode === 'syllabus' ? (
              <select
                aria-label="Examination type"
                value={exam}
                onChange={(e) => setExamOverride(e.target.value)}
                className={link}
              >
                <option value="mid_sem">Mid-Semester</option>
                <option value="end_sem">End-Semester</option>
              </select>
            ) : (
              <input
                type="search"
                aria-label="Search learning content"
                placeholder="Search…"
                className={link}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
          </div>
        )}
        {data && mode === 'vault' && !savedOnly && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select
              aria-label="Resource type"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className={link}
            >
              <option value="all">All document types</option>
              {Object.entries(materialLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select aria-label="Chapter" value={effectiveChapter} onChange={(e) => setVaultChapter(e.target.value)} className={`${link} max-w-full`}>
              <option value="all">All chapters</option>
              {vaultChapters.map((c) => <option key={c.id} value={c.id}>
                {effectiveSubject === 'all' ? `${data.subjects.find((s) => s.id === c.subject_id)?.code} · ` : ''}
                Chapter {c.display_label?.trim() || c.unit_number} · {c.name}
              </option>)}
            </select>
          </div>
        )}
        {data && mode === 'subjects' && (
          subjects.length ? (
            <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
              {subjects
                .filter((s) =>
                  `${s.name} ${s.code}`.toLowerCase().includes(search.toLowerCase()),
                )
                .map((s) => {
                  const list = data.chapters.filter((c) => c.subject_id === s.id);
                  const doneCount = list.filter((c) => completedChapters.has(c.id)).length;
                  const pct = list.length ? Math.round((doneCount * 100) / list.length) : 0;
                  const radius = 16;
                  const circ = 2 * Math.PI * radius;
                  const offset = circ - (pct / 100) * circ;
                  return (
                    <Link
                      key={s.id}
                      href={`/subjects/${s.slug}`}
                      className="flex min-h-11 flex-col gap-3 p-4 transition-colors hover:bg-[var(--surface-3)] first:rounded-t-2xl last:rounded-b-2xl sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <svg width="40" height="40" viewBox="0 0 40 40" className="-rotate-90 shrink-0" aria-hidden="true">
                          <circle cx="20" cy="20" r={radius} fill="none" stroke="var(--line)" strokeWidth="3.5" />
                          <circle cx="20" cy="20" r={radius} fill="none" stroke="var(--progress)" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={offset} />
                        </svg>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[var(--accent-text)]">
                            {s.code} · {subjectSemesterLabel(s, managedSemesters, semesterLinks)}
                          </div>
                          <div className="text-base font-semibold text-[var(--text)] truncate">{s.name}</div>
                          {s.description && (
                            <p className="text-sm text-[var(--text-2)] line-clamp-1">{s.description}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 pl-13 sm:pl-0">
                        <span className="font-mono text-xs font-medium tabular-nums text-[var(--text-2)]">
                          {doneCount}/{list.length} chapters · {pct}%
                        </span>
                      </div>
                    </Link>
                  );
                })}
            </div>
          ) : (
            <div className={box}>
              <p className="text-sm text-[var(--text-2)]">No subjects have been published.</p>
            </div>
          )
        )}
        {data &&
          mode === 'subject' &&
          (subject ? (
            <SubjectLibrary
              key={subject.id}
              paid={data.paid}
              onPreview={setViewer}
              completed={completedChapters}
              saving={Boolean(saving)}
              onCompletion={(id, value) => saveProgress(id, 'chapter', value)}
              chapters={data.chapters.filter(
                (chapter) => chapter.subject_id === subject.id,
              )}
              resources={data.resources.filter(
                (resource) => resource.subject_id === subject.id,
              )}
            />
          ) : activeCrossSemester ? (
            <div className={`${box} space-y-3`}>
              <p className="text-sm font-medium text-[var(--text)]">
                This is from {activeCrossSemester.targetSemesterName || `Semester ${activeCrossSemester.targetSemesterNumber ?? ''}`}. Switch semester to view?
              </p>
              <div className="flex flex-wrap gap-2">
                {activeCrossSemester.targetSemesterId && (
                  <>
                    <button
                      type="button"
                      onClick={() => setViewingSemesterId(activeCrossSemester.targetSemesterId ?? null)}
                      className={link}
                    >
                      Browse temporarily
                    </button>
                    <button
                      type="button"
                      disabled={switchingSem}
                      onClick={async () => {
                        setSwitchingSem(true);
                        try {
                          await learningRequest('/api/student/profile', {
                            method: 'PATCH',
                            body: JSON.stringify({ current_semester_id: activeCrossSemester.targetSemesterId }),
                          });
                          invalidateLearningCache();
                          window.dispatchEvent(new Event('lockdin-progress-updated'));
                          setViewingSemesterId(null);
                          await refresh(true);
                        } finally {
                          setSwitchingSem(false);
                        }
                      }}
                      className="inline-flex min-h-10 items-center rounded-xl bg-[var(--accent)] px-4 text-xs font-bold text-[#202B36] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      {switchingSem ? 'Switching...' : `Switch My Semester to ${activeCrossSemester.targetSemesterName || 'this semester'}`}
                    </button>
                  </>
                )}
                <Link href="/subjects" className={link}>
                  Back to my semester
                </Link>
              </div>
            </div>
          ) : (
            <p>Subject not found or not published.</p>
          ))}
        {data &&
          mode === 'chapter' &&
          (chapter ? (
            <>
              <section className={box}>
                <div className="mb-4 flex items-center gap-2">
                  <CheckCircle2 size={18} strokeWidth={1.5} className="text-[var(--accent)]" />
                  <h2 className="type-card-title text-[var(--text)]">Chapter syllabus & completion</h2>
                </div>
                {topicList(topics(chapter.id))}
              </section>
              <section className={box}>
                <MaterialGroups
                  items={data.resources.filter(
                    (resource) => resource.unit_id === chapter.id,
                  )}
                  paid={data.paid}
                  onPreview={setViewer}
                />
              </section>
            </>
          ) : (
            <p>Chapter not found or not published.</p>
          ))}
        {data && mode === 'vault' && (
          <section aria-label={savedOnly ? 'Saved notes' : 'Vault notes'}>
            {savedOnly && <h2 className="mb-3 text-lg font-semibold">Saved in this browser</h2>}
            {resources(vaultResources)}
          </section>
        )}
        {data && mode === 'syllabus' && (
          <>
            {data.syllabi
              .filter(
                (s) => subjectIds.has(s.subject_id) && s.exam_type === exam,
              )
              .map((syllabus) => (
                <section key={syllabus.id} className={`${box} space-y-4`}>
                  <header>
                    <h2 className="text-lg font-medium">
                      {
                        data.subjects.find((s) => s.id === syllabus.subject_id)
                          ?.name
                      }{' '}
                      — {syllabus.title}
                    </h2>
                    <p className="mt-1 text-xs text-[var(--text-2)]">
                      Last updated{' '}
                      {new Date(syllabus.updated_at).toLocaleDateString(
                        'en-IN',
                        { timeZone: 'Asia/Kolkata' },
                      )}
                    </p>
                  </header>
                  {syllabus.document && (
                    <div className="flex flex-wrap items-center gap-2">
                      <a className={link} href={`/api/student/syllabus/${syllabus.id}/download`} download>
                        <FileText size={14} aria-hidden="true" /> Download teacher’s syllabus
                      </a>
                      <span className="max-w-full break-words text-xs text-[var(--text-2)]">
                        {syllabus.document.file_name} · {syllabus.document.file_size >= 1024 * 1024
                          ? `${(syllabus.document.file_size / (1024 * 1024)).toFixed(1)} MB`
                          : `${Math.max(1, Math.ceil(syllabus.document.file_size / 1024))} KB`}
                      </span>
                    </div>
                  )}
                  {syllabus.instructions && (
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-2)]">
                      {syllabus.instructions}
                    </p>
                  )}
                  {data.chapters
                    .filter((c) => c.subject_id === syllabus.subject_id)
                    .map((chapter) => {
                      const entries = data.syllabusItems.filter(
                        (i) =>
                          i.syllabus_id === syllabus.id &&
                          topics(chapter.id).some((t) => t.id === i.topic_id),
                      );
                      return entries.length ? (
                        <div
                          key={chapter.id}
                          className="space-y-3 border-t border-[var(--line)] pt-4"
                        >
                          <h3 className="text-sm font-medium">
                            Chapter {chapter.display_label?.trim() || chapter.unit_number}: {chapter.name}
                          </h3>
                          {entries.map((i) => {
                            const topic = data.topics.find(
                              (t) => t.id === i.topic_id,
                            )!;
                            return (
                              <div
                                key={i.id}
                                className="flex items-start justify-between gap-3 text-xs"
                              >
                                <label className="flex items-start gap-3">
                                  <input
                                    type="checkbox"
                                    disabled={!i.included || saving !== null}
                                    checked={
                                      i.included && progress.has(topic.id)
                                    }
                                    onChange={() => void saveProgress(topic.id, 'topic', !progress.has(topic.id))}
                                    className="accent-[var(--accent)]"
                                  />
                                  <span>
                                    {topic.chapter_coverage
                                      ? 'Whole chapter'
                                      : topic.name}
                                    {i.note && (
                                      <span className="mt-1 block text-[var(--text-2)]">
                                        {i.note}
                                      </span>
                                    )}
                                  </span>
                                </label>
                                <span
                                  className={
                                    i.included
                                      ? 'text-[var(--accent)]'
                                      : 'text-[var(--text-2)]'
                                  }
                                >
                                  {i.included ? 'Included' : 'Excluded'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : null;
                    })}
                </section>
              ))}
            {!data.syllabi.some(
              (s) => subjectIds.has(s.subject_id) && s.exam_type === exam,
            ) && (
              <p className="text-sm text-[var(--text-2)]">
                The administrator has not published a syllabus for this
                selection. No exam coverage is assumed.
              </p>
            )}
          </>
        )}
        {viewer && (
          <DocumentViewer
            key={viewer}
            resourceId={viewer}
            activeVersion={data?.resources.find(resource => resource.id === viewer && resource.file_kind !== 'link')?.active_version_id ?? undefined}
            onClose={() => setViewer(null)}
          />
        )}
      </div>
    </PageShell>
  );
}
