'use client';
import { useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Bookmark,
  CheckCircle2,
  FileText,
  LockKeyhole,
  Share2,
  Sparkles,
  Swords,
} from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';
import { useLayoutPreference } from '@/components/layout/use-layout-preference';
import { PageShell } from '@/components/layout/PageShell';
import { DocumentViewer } from './DocumentViewer';
import { learningRequest, useLearningCatalog } from './use-learning';
import type { LearningResource, LearningTopic } from '@/lib/learning/types';

const emptySaved: string[] = [];
const validSaved = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= 5000 &&
  value.every((id) => typeof id === 'string');
const box = 'rounded-xl border border-[#2A2C35] bg-[#1D1F26] p-4 sm:p-5';
const link =
  'inline-flex items-center gap-2 rounded-lg border border-[#2A2C35] bg-[#111218] px-3 py-2 text-xs hover:border-[#B6F36A]';
export function LearningBrowser({
  mode,
  slug,
  chapterId,
  initialResource,
}: {
  mode: 'subjects' | 'subject' | 'chapter' | 'vault' | 'syllabus';
  slug?: string;
  chapterId?: string;
  initialResource?: string;
}) {
  const { data, error, loading, refresh } = useLearningCatalog();
  const { profile } = useStudent();
  const [saved, setSaved] = useLayoutPreference(
    `lockdin.resource-bookmarks.v1.${profile.id}`,
    emptySaved,
    validSaved,
  );
  const [savedOnly, setSavedOnly] = useState(false),
    [kind, setKind] = useState('all');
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
  const subjects = (data?.subjects || []).filter(
    (s) =>
      (semester === 'all' || String(s.semester) === semester) &&
      (effectiveSubject === 'all' || s.id === effectiveSubject),
  );
  const subjectIds = new Set(subjects.map((s) => s.id));
  const progress = new Set(data?.progress || []);
  async function toggle(topic: LearningTopic) {
    setSaving(topic.id);
    setSaveError('');
    try {
      await learningRequest('/api/student/progress/' + topic.id, {
        method: 'PATCH',
        body: JSON.stringify({ completed: !progress.has(topic.id) }),
      });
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
              onChange={() => void toggle(t)}
            />
            <span>
              <span>{t.name}</span>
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
            key={r.id}
            className="flex min-w-0 flex-col rounded-xl border border-[#2A2C35] bg-[#111218] p-4"
          >
            <div className="mb-3 flex items-center gap-2 text-[10px] uppercase tracking-wide text-[#A78BFA]">
              <FileText size={14} />
              {r.file_kind} · View only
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
                  <button
                    aria-label={`Share ${r.title}`}
                    title="Copy protected link"
                    className={link}
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(
                          `${window.location.origin}/vault?subject=${data?.subjects.find((s) => s.id === r.subject_id)?.slug || ''}&resource=${encodeURIComponent(r.id)}`,
                        )
                        .catch(() =>
                          setSaveError(
                            'The protected link could not be copied.',
                          ),
                        );
                    }}
                  >
                    <Share2 size={13} />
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
            </div>
          </article>
        ))
      ) : (
        <p className="text-xs text-[#9B9CAA]">
          No materials have been published in this section yet.
        </p>
      )}
    </div>
  );
  const chapterCards = (subjectId: string) => (
    <div className="space-y-3">
      {data?.chapters
        .filter((c) => c.subject_id === subjectId)
        .map((c) => {
          const list = topics(c.id),
            done = list.filter((t) => progress.has(t.id)).length;
          return (
            <article key={c.id} className={box}>
              <Link
                href={`/subjects/${subject?.slug || data.subjects.find((s) => s.id === subjectId)?.slug}/chapters/${c.id}`}
                className="flex items-start justify-between gap-3"
              >
                <div>
                  <p className="mb-1 text-[10px] uppercase tracking-wide text-[#B6F36A]">
                    Chapter {c.unit_number}
                  </p>
                  <h2 className="font-medium">{c.name}</h2>
                  <p className="mt-2 text-xs text-[#9B9CAA]">{c.description}</p>
                </div>
                <BookOpen size={18} className="shrink-0 text-[#A78BFA]" />
              </Link>
              <div className="mt-4 flex flex-wrap gap-3 text-[11px] text-[#9B9CAA]">
                <span>
                  {done}/{list.length} topics completed
                </span>
                <span>
                  {data.resources.filter((r) => r.unit_id === c.id).length}{' '}
                  resources
                </span>
                {['mid_sem', 'end_sem'].map((kind) => {
                  const revisions = data.syllabi.filter(
                    (s) => s.subject_id === subjectId && s.exam_type === kind,
                  );
                  const covered = data.syllabusItems.filter(
                    (i) =>
                      i.included &&
                      revisions.some((s) => s.id === i.syllabus_id) &&
                      list.some((t) => t.id === i.topic_id),
                  );
                  return (
                    <span key={kind}>
                      {kind === 'mid_sem' ? 'Mid-sem' : 'End-sem'}:{' '}
                      {covered.length} topics included
                    </span>
                  );
                })}
              </div>
              <progress
                max={Math.max(1, list.length)}
                value={done}
                className="mt-3 h-1 w-full accent-[#B6F36A]"
              />
              <details className="mt-3 text-xs">
                <summary className="cursor-pointer text-[#A78BFA]">
                  Topics covered
                </summary>
                <ul className="mt-2 space-y-1 text-[#9B9CAA]">
                  {list.map((t) => (
                    <li key={t.id}>{t.name}</li>
                  ))}
                </ul>
              </details>
            </article>
          );
        })}
      {!data?.chapters.some((c) => c.subject_id === subjectId) && (
        <p className="text-sm text-[#9B9CAA]">
          Chapters are being reviewed. Published chapters will appear here.
        </p>
      )}
    </div>
  );
  const filteredResources = (data?.resources || []).filter(
    (r) =>
      subjectIds.has(r.subject_id) &&
      (kind === 'all' || r.file_kind === kind) &&
      (!savedOnly || saved.includes(r.id)) &&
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
          <div className="flex flex-wrap gap-2">
            <Link href="/subjects/syllabus" className={link}>
              Syllabus
            </Link>
            <Link href="/vault" className={link}>
              <Archive size={13} />
              Vault
            </Link>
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
                <Link href={`/quiz?subject=${subject.slug}`} className={link}>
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
        {data && ['subjects', 'vault', 'syllabus'].includes(mode) && (
          <div className="flex flex-wrap gap-3">
            <select
              aria-label="Semester"
              value={semester}
              onChange={(e) => {
                setSemester(e.target.value);
                setSubjectFilter('all');
              }}
              className={link}
            >
              <option value="all">All semesters</option>
              {[...new Set(data.subjects.map((s) => s.semester))]
                .sort((a, b) => a - b)
                .map((s) => (
                  <option key={s} value={s}>
                    Semester {s}
                  </option>
                ))}
            </select>
            {mode !== 'subjects' && (
              <select
                aria-label="Subject"
                className={`${link} max-w-full`}
                value={effectiveSubject}
                onChange={(e) => setSubjectFilter(e.target.value)}
              >
                <option value="all">All subjects</option>
                {data.subjects
                  .filter(
                    (s) =>
                      semester === 'all' || String(s.semester) === semester,
                  )
                  .map((s) => (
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
        {data && mode === 'vault' && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select
              aria-label="Resource type"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className={link}
            >
              <option value="all">All document types</option>
              <option value="pdf">PDF</option>
              <option value="pptx">PowerPoint</option>
              <option value="link">Study links</option>
            </select>
            <label className="flex items-center gap-2 text-[#9B9CAA]">
              <input
                type="checkbox"
                checked={savedOnly}
                onChange={(e) => setSavedOnly(e.target.checked)}
                className="accent-[#B6F36A]"
              />
              Saved in this browser
            </label>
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
                const list = data.topics.filter((t) =>
                  data.chapters.some(
                    (c) => c.id === t.unit_id && c.subject_id === s.id,
                  ),
                );
                return (
                  <article key={s.id} className={`${box} space-y-4`}>
                    <div className="flex justify-between text-xs">
                      <span className="text-[#B6F36A]">{s.code}</span>
                      <span className="text-[#9B9CAA]">
                        Semester {s.semester}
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
                      {
                        data.chapters.filter((c) => c.subject_id === s.id)
                          .length
                      }{' '}
                      chapters · {list.filter((t) => progress.has(t.id)).length}
                      /{list.length} topics complete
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
            <>
              {chapterCards(subject.id)}
              <section className={box}>
                <h2 className="mb-4 font-medium">Subject resources</h2>
                {resources(
                  data.resources.filter((r) => r.subject_id === subject.id),
                )}
              </section>
            </>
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
              {(['teacher', 'student', 'premium'] as const).map((category) => (
                <section key={category} className={box}>
                  <h2 className="mb-4 font-medium">
                    {category === 'teacher'
                      ? 'Professor’s Materials'
                      : category === 'student'
                        ? 'Student Notes'
                        : 'LOCKD.IN Premium Materials'}
                  </h2>
                  {resources(
                    data.resources.filter(
                      (r) =>
                        r.unit_id === chapter.id && r.category === category,
                    ),
                  )}
                </section>
              ))}
            </>
          ) : (
            <p>Chapter not found or not published.</p>
          ))}
        {data && mode === 'vault' && resources(filteredResources)}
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
                            Chapter {chapter.unit_number}: {chapter.name}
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
                                    onChange={() => void toggle(topic)}
                                    className="accent-[#B6F36A]"
                                  />
                                  <span>
                                    {topic.name}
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
            onClose={() => setViewer(null)}
          />
        )}
      </div>
    </PageShell>
  );
}
