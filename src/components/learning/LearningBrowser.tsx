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
import { useLayoutPreference } from '@/components/layout/use-layout-preference';
import { PageShell } from '@/components/layout/PageShell';
import { DocumentViewer } from './LazyDocumentViewer';
import { MaterialGroups, SubjectLibrary } from './SubjectLibrary';
import { learningRequest, useLearningCatalog } from './use-learning';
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
const box = 'rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-4 sm:p-5';
const link =
  'inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#2A2C35] bg-[#111218] px-3 py-2 text-xs hover:border-[#B6F36A]';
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
  const { data, error, loading, refresh } = useLearningCatalog(mode === 'vault' ? 'vault' : undefined);
  useEffect(() => {
    if (data && initialItem) document.getElementById(`resource-${initialItem}`)?.scrollIntoView({ block: 'center' });
  }, [data, initialItem]);
  const { profile } = useStudent();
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
    [exam, setExam] = useState('mid_sem'),
    [viewer, setViewer] = useState<string | null>(initialResource || null),
    [saving, setSaving] = useState<string | null>(null),
    [saveError, setSaveError] = useState('');
  const subject = data?.subjects.find((s) => s.slug === slug),
    chapter = data?.chapters.find(
      (c) => c.id === chapterId && c.subject_id === subject?.id,
    );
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
      if (kind === 'chapter') window.dispatchEvent(new Event('chapter-progress-saved'));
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
            className="flex items-start gap-3 rounded-lg bg-[#111218] p-3 text-sm"
          >
            <input
              type="checkbox"
              className="mt-1 accent-[#B6F36A]"
              checked={progress.has(t.id)}
              disabled={saving !== null}
              onChange={() => void saveProgress(t.id, 'topic', !progress.has(t.id))}
            />
            <span>
              <span>{t.chapter_coverage ? 'Whole chapter' : t.name}</span>
              {t.description && (
                <span className="mt-1 block text-xs leading-relaxed text-[#9B9CAA]">
                  {t.description}
                </span>
              )}
            </span>
          </label>
        ))
      ) : (
        <p className="text-xs text-[#9B9CAA]">
          Topics have not been published yet.
        </p>
      )}
    </div>
  );
  const resources = (items: LearningResource[]) => (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.length ? (
        items.map((r) => (
          <article
            key={r.id} id={`resource-${r.id}`}
            className="flex min-w-0 flex-col rounded-xl border border-[#2A2C35] bg-[#111218] p-4"
          >
            <div className="mb-3 flex items-center gap-2 text-[10px] uppercase tracking-wide text-[#A78BFA]">
              <FileText size={14} />
              {r.file_kind}
              {r.downloadable ? ' · Download available' : ' · View only'}
            </div>
            <h3 className="break-words text-sm font-medium">{r.title}</h3>
            {r.description && (
              <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[#9B9CAA]">
                {r.description}
              </p>
            )}
            <p className="mt-2 text-[10px] text-[#9B9CAA]">
              {r.source_attribution}
            </p>
            <div className="mt-auto pt-4">
              {mode === 'vault' && (
                <div className="mb-3 flex gap-2">
                  <button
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
                      size={13}
                      className={
                        saved.includes(r.id)
                          ? 'fill-[#B6F36A] text-[#B6F36A]'
                          : ''
                      }
                    />
                  </button>
                </div>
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
                  <button onClick={() => setViewer(r.id)} className={link}>
                    Preview {r.file_kind.toUpperCase()}
                  </button>
                )
              ) : (
                <Link className={link} href="/subscription-required">
                  <LockKeyhole size={13} />
                  {!data?.paid
                    ? 'Subscription required'
                    : 'Preview unavailable'}
                </Link>
              )}
              {r.downloadable && (
                <a
                  className={`${link} ml-2`}
                  href={`/api/student/resources/${encodeURIComponent(r.id)}/download`}
                >
                  Download
                </a>
              )}
              {mode === 'vault' && r.accessible && <ReportIssue context={{ page: '/vault', category: 'material', reference: r.id }} />}
            </div>
          </article>
        ))
      ) : (
        <p className="text-xs text-[#9B9CAA]">
          {savedOnly
            ? 'No saved notes yet. Use the bookmark button on a note to save it here.'
            : 'No materials have been published in this section yet.'}
        </p>
      )}
    </div>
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
            className="inline-flex items-center gap-2 text-xs text-[#9B9CAA]"
          >
            <ArrowLeft size={14} />
            {mode === 'chapter' ? 'Back to subject' : 'All subjects'}
          </Link>
        )}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="mb-1 text-[10px] uppercase tracking-wider text-[#B6F36A]">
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
            <p className="mt-2 text-xs text-[#9B9CAA]">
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
                className={`${link} ${savedOnly ? 'text-[#B6F36A]' : ''}`}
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
          <p role="status" className="text-sm text-[#9B9CAA]">
            Loading learning content…
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-[#FF826C]">
            {error}{' '}
            <button className="underline" onClick={() => void refresh()}>
              Retry
            </button>
          </p>
        )}
        {saveError && (
          <p role="alert" className="text-sm text-[#FF826C]">
            {saveError}
          </p>
        )}
        {data && !savedOnly && ['subjects', 'vault', 'syllabus'].includes(mode) && (
          <div className="flex flex-wrap gap-3">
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
              <option value="all">All semesters</option>
              {semesterMenu.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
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
                onChange={(e) => setExam(e.target.value)}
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
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {subjects
              .filter((s) =>
                `${s.name} ${s.code}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((s) => {
                const list = data.chapters.filter((c) => c.subject_id === s.id);
                return (
                  <article key={s.id} className={`${box} space-y-4`}>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#B6F36A]">{s.code}</span>
                      <span className="text-[#9B9CAA]">
                        {subjectSemesterLabel(s, managedSemesters, semesterLinks)}
                      </span>
                    </div>
                    <Link
                      href={`/subjects/${s.slug}`}
                      className="block text-lg font-medium"
                    >
                      {s.name}
                    </Link>
                    <p className="text-xs leading-relaxed text-[#9B9CAA]">
                      {s.description}
                    </p>
                    <p className="text-xs text-[#9B9CAA]">
                      {list.filter((c) => completedChapters.has(c.id)).length}/{list.length} chapters completed
                    </p>
                    <Link className={link} href={`/subjects/${s.slug}`}>
                      Open subject
                    </Link>
                  </article>
                );
              })}
            {!subjects.length && (
              <p className="text-sm text-[#9B9CAA]">
                No subjects have been published.
              </p>
            )}
          </div>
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
          ) : (
            <p>Subject not found or not published.</p>
          ))}
        {data &&
          mode === 'chapter' &&
          (chapter ? (
            <>
              <section className={box}>
                <div className="mb-4 flex items-center gap-2">
                  <CheckCircle2 size={17} className="text-[#B6F36A]" />
                  <h2 className="font-medium">Chapter syllabus & completion</h2>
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
                    <p className="mt-1 text-[10px] text-[#9B9CAA]">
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
                      <span className="max-w-full break-words text-xs text-[#9B9CAA]">
                        {syllabus.document.file_name} · {syllabus.document.file_size >= 1024 * 1024
                          ? `${(syllabus.document.file_size / (1024 * 1024)).toFixed(1)} MB`
                          : `${Math.max(1, Math.ceil(syllabus.document.file_size / 1024))} KB`}
                      </span>
                    </div>
                  )}
                  {syllabus.instructions && (
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#9B9CAA]">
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
                          className="space-y-3 border-t border-[#2A2C35] pt-4"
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
                                    className="accent-[#B6F36A]"
                                  />
                                  <span>
                                    {topic.chapter_coverage
                                      ? 'Whole chapter'
                                      : topic.name}
                                    {i.note && (
                                      <span className="mt-1 block text-[#9B9CAA]">
                                        {i.note}
                                      </span>
                                    )}
                                  </span>
                                </label>
                                <span
                                  className={
                                    i.included
                                      ? 'text-[#B6F36A]'
                                      : 'text-[#9B9CAA]'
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
              <p className="text-sm text-[#9B9CAA]">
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
            activeVersion={data?.resources.find(resource => resource.id === viewer && /^(ppt|pptx)$/.test(resource.file_kind))?.active_version_id ?? undefined}
            onClose={() => setViewer(null)}
          />
        )}
      </div>
    </PageShell>
  );
}
