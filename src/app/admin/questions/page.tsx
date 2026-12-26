'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { asText, button, card, field, hubFetch, Label, primary } from '@/components/hub/ui';
import { useAdminSemester } from '@/components/admin/AdminSemesterContext';
import type { BattleQuestion } from '@/lib/battle-types';

const api = '/api/admin/battle-questions';
const uploadApi = '/api/admin/battle-questions/upload';
type Difficulty = 'easy' | 'medium' | 'hard';
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];
type Subject = { id: string; name: string; semester?: number | null };
type Question = Required<BattleQuestion> & {
  id: string;
  difficulty: string;
  status: string;
  subject_id: string;
  chapter_id: string;
  topic_id: string | null;
  evidence_excerpt: string;
  source: { id: string; title: string; page: number | null; version: string | null };
};
type Report = {
  battle_id: string;
  round: number;
  reason: string;
  created_at: string;
  question?: { question_id: string; snapshot: BattleQuestion };
};
type Coverage = Record<string, { easy: number; medium: number; hard: number }>;
type Data = {
  bank: Question[];
  totalMatching?: number;
  totalApproved?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  reports: Report[];
  subjects: Subject[];
  chapters: (Subject & { subject_id: string })[];
  topics: (Subject & { unit_id: string })[];
  coverage?: Coverage;
};
type PreviewItem = {
  question: string;
  options: [string, string, string, string];
  correct: number;
  explanation: string;
};
type UploadPreview = {
  subjectId: string;
  chapterId: string;
  difficulty: Difficulty;
  fileName: string;
  questions: PreviewItem[];
  skippedCount: number;
  warnings: string[];
  hasMore?: boolean;
};

export default function BattleQuestions() {
  const { matchesSubject } = useAdminSemester();
  const [data, setData] = useState<Data | null>(null);
  const [filter, setFilter] = useState('approved');
  const [filterSubject, setFilterSubject] = useState('');
  const [filterChapter, setFilterChapter] = useState('');
  const [filterDifficulty, setFilterDifficulty] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showCoverage, setShowCoverage] = useState(true);

  const [subject, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const [uploadSubject, setUploadSubject] = useState('');
  const [uploadChapter, setUploadChapter] = useState('');
  const [uploadFiles, setUploadFiles] = useState<Record<Difficulty, File | null>>({
    easy: null,
    medium: null,
    hard: null,
  });
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [previews, setPreviews] = useState<UploadPreview[]>([]);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  // After a semester switch, nothing may stay pointed at a subject of the old semester.
  const elsewhere = (id: string) => {
    const item = data?.subjects.find((entry) => entry.id === id);
    return Boolean(item && !busy && !matchesSubject(item.id, item.semester));
  };
  if (elsewhere(filterSubject)) { setFilterSubject(''); setFilterChapter(''); }
  if (elsewhere(subject)) { setSubject(''); setChapter(''); }
  if (elsewhere(uploadSubject)) { setUploadSubject(''); setUploadChapter(''); setPreviews([]); }

  // "All subjects" means all of the picked semester. The bulk delete below uses the same list.
  const mine = data?.subjects.filter((item) => matchesSubject(item.id, item.semester)) ?? [];
  const semesterSubjects = !data || mine.length === data.subjects.length ? '' : mine.map((item) => item.id).sort().join(',') || '00000000-0000-0000-0000-000000000000';
  const [listed, setListed] = useState(semesterSubjects);
  if (listed !== semesterSubjects) { setListed(semesterSubjects); setPage(1); }

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const qs = new URLSearchParams();
        if (filter) qs.set('status', filter);
        if (filterSubject) qs.set('subjectId', filterSubject);
        else if (semesterSubjects) qs.set('subjectIds', semesterSubjects);
        if (filterChapter) qs.set('chapterId', filterChapter);
        if (filterDifficulty) qs.set('difficulty', filterDifficulty);
        if (appliedSearch) qs.set('q', appliedSearch);
        qs.set('page', String(page));
        qs.set('pageSize', String(pageSize));
        const result = await hubFetch<Data>(`${api}?${qs.toString()}`, undefined, signal);
        if (!signal?.aborted) {
          setData(result);
          setError('');
        }
      } catch (problem) {
        if (!signal?.aborted) {
          setError(problem instanceof Error ? problem.message : 'Question bank unavailable.');
        }
      }
    },
    [filter, filterSubject, semesterSubjects, filterChapter, filterDifficulty, appliedSearch, page, pageSize],
  );

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void refresh(controller.signal);
    });
    return () => controller.abort();
  }, [refresh]);

  const change = async (input: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await hubFetch<{
        available?: number;
        pending?: number;
        generating?: boolean;
        deletedCount?: number;
      }>(api, input);
      if (input.action === 'generate') {
        setNotice(
          result.generating
            ? 'This question set is already generating.'
            : `${result.available ?? 0} approved · ${result.pending ?? 0} waiting for review.`,
        );
      } else if (input.action === 'delete' || input.action === 'delete-scope') {
        setNotice(`Permanently deleted ${result.deletedCount ?? 1} question(s) from the bank.`);
      } else {
        setNotice('Review saved.');
      }
      await refresh();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Question bank update failed.');
    } finally {
      setBusy(false);
    }
  };

  const generate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void change({
      action: 'generate',
      subject,
      chapter,
      topic: asText(form, 'topic'),
      difficulty: asText(form, 'difficulty'),
      count: Number(form.get('count')),
    });
  };

  const selectedFilesCount = DIFFICULTIES.filter((d) => Boolean(uploadFiles[d])).length;

  const extractPreview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !uploadSubject || !uploadChapter || !selectedFilesCount) return;
    setBusy(true);
    setError('');
    setNotice('');
    setPreviews([]);
    const extracted: UploadPreview[] = [];
    const batchSize = 25;
    const maxBatches = 40;
    try {
      for (const diff of DIFFICULTIES) {
        const file = uploadFiles[diff];
        if (!file) continue;
        const collected: PreviewItem[] = [];
        const seenStems = new Set<string>();
        const warnings: string[] = [];
        let skippedCount = 0;
        let batchStart = 1;
        for (let b = 0; b < maxBatches; b += 1) {
          setProgressText(
            `Extracting ${diff} ${batchStart}–${batchStart + batchSize - 1} from ${file.name}${
              collected.length ? ` (${collected.length} found)` : ''
            }…`,
          );
          const form = new FormData();
          form.append('subjectId', uploadSubject);
          form.append('chapterId', uploadChapter);
          form.append('difficulty', diff);
          form.append('batchStart', String(batchStart));
          form.append('batchSize', String(batchSize));
          form.append('file', file);
          const res = await fetch(uploadApi, { method: 'POST', body: form });
          const rawText = await res.text();
          let body: (UploadPreview & { error?: string }) | null = null;
          try {
            body = rawText ? (JSON.parse(rawText) as UploadPreview & { error?: string }) : null;
          } catch {
            body = null;
          }
          if (!res.ok || !body) {
            throw new Error(
              (typeof body?.error === 'string' && body.error) ||
                `Upload failed for ${file.name} (HTTP ${res.status}).`,
            );
          }
          skippedCount += body.skippedCount ?? 0;
          if (body.warnings?.length) warnings.push(...body.warnings);
          let addedInBatch = 0;
          for (const q of body.questions ?? []) {
            const stem = q.question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
            if (!stem || seenStems.has(stem)) continue;
            seenStems.add(stem);
            collected.push(q);
            addedInBatch += 1;
          }
          if (!body.hasMore || addedInBatch === 0) break;
          batchStart += batchSize;
        }
        extracted.push({
          subjectId: uploadSubject,
          chapterId: uploadChapter,
          difficulty: diff,
          fileName: file.name,
          questions: collected,
          skippedCount,
          warnings: [...new Set(warnings)],
        });
      }
      setPreviews(extracted);
      const total = extracted.reduce((sum, item) => sum + (item.questions?.length ?? 0), 0);
      setNotice(
        `Extracted ${total} questions across ${extracted.length} file${
          extracted.length === 1 ? '' : 's'
        }. Review below and click Approve & save all.`,
      );
    } catch (problem) {
      if (extracted.length) setPreviews(extracted);
      setError(
        problem instanceof Error ? problem.message : 'Could not extract questions from file.',
      );
    } finally {
      setProgressText('');
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    const nonEmpty = previews.filter((p) => p.questions.length > 0);
    if (busy || !nonEmpty.length) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let totalInserted = 0;
      let totalSkipped = 0;
      const summaryParts: string[] = [];
      for (const item of nonEmpty) {
        let scopeTotal = 0;
        for (let offset = 0; offset < item.questions.length; offset += 100) {
          const chunk = item.questions.slice(offset, offset + 100);
          setProgressText(
            `Saving ${item.difficulty} (${Math.min(
              offset + chunk.length,
              item.questions.length,
            )}/${item.questions.length})…`,
          );
          const result = await hubFetch<{
            insertedCount: number;
            skippedDuplicates: number;
            totalApprovedForScope: number;
          }>(uploadApi, {
            subjectId: item.subjectId,
            chapterId: item.chapterId,
            difficulty: item.difficulty,
            fileName: item.fileName,
            replaceExisting: offset === 0 && replaceExisting,
            questions: chunk,
          });
          totalInserted += result.insertedCount;
          totalSkipped += result.skippedDuplicates;
          scopeTotal = result.totalApprovedForScope;
        }
        summaryParts.push(`${item.difficulty}: ${scopeTotal}`);
      }
      setPreviews([]);
      setUploadFiles({ easy: null, medium: null, hard: null });
      setNotice(
        `Saved ${totalInserted} questions (${totalSkipped} duplicates skipped). Chapter totals → ${summaryParts.join(
          ' · ',
        )}.`,
      );
      await refresh();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Failed to save uploaded questions.');
    } finally {
      setProgressText('');
      setBusy(false);
    }
  };

  const subjectMap = useMemo(
    () => new Map((data?.subjects ?? []).map((s) => [s.id, s.name])),
    [data?.subjects],
  );
  const chapterMap = useMemo(
    () => new Map((data?.chapters ?? []).map((c) => [c.id, c])),
    [data?.chapters],
  );

  const totalPreviewQuestions = previews.reduce((sum, p) => sum + p.questions.length, 0);
  const selectedCoverage = uploadChapter
    ? data?.coverage?.[uploadChapter] ?? { easy: 0, medium: 0, hard: 0 }
    : null;
  const totalApproved = data?.totalApproved ?? 0;
  const totalMatching = data?.totalMatching ?? data?.bank.length ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const hasBulkScope = Boolean(filter || filterSubject || filterChapter || filterDifficulty || appliedSearch);

  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Battle &amp; Quiz question bank</h1>
          <p className="text-xs text-[var(--text-2)]">
            Total approved library: <strong className="text-[var(--accent)]">{totalApproved.toLocaleString()}</strong> questions across published chapters
          </p>
        </div>
        <button
          type="button"
          className={button}
          onClick={() => setShowCoverage((prev) => !prev)}
        >
          {showCoverage ? 'Hide chapter matrix' : 'Show chapter matrix'}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-[var(--accent-text)]">
          {notice}
        </p>
      )}

      {showCoverage && data && (
        <section className={card + ' grid gap-2'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Subject &amp; Chapter Coverage Matrix</h2>
            <span className="text-xs text-[var(--text-2)]">Click any chapter row to filter below</span>
          </div>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-[var(--line)]">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[var(--surface-2)] text-[var(--text-2)]">
                <tr>
                  <th className="px-3 py-2 font-medium">Subject</th>
                  <th className="px-3 py-2 font-medium">Chapter</th>
                  <th className="px-3 py-2 text-right font-medium text-[var(--success-text)]">Easy</th>
                  <th className="px-3 py-2 text-right font-medium text-[var(--accent-text)]">Medium</th>
                  <th className="px-3 py-2 text-right font-medium text-[var(--danger-text)]">Hard</th>
                  <th className="px-3 py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {(data?.chapters ?? [])
                  .filter((ch) => {
                    const sub = data?.subjects?.find((s) => s.id === ch.subject_id) as
                      | (Subject & { semester?: number })
                      | undefined;
                    return matchesSubject(ch.subject_id, sub?.semester ?? null);
                  })
                  .map((ch) => {
                  const counts = data.coverage?.[ch.id] ?? { easy: 0, medium: 0, hard: 0 };
                  const sum = counts.easy + counts.medium + counts.hard;
                  const active = filterChapter === ch.id;
                  return (
                    <tr
                      key={ch.id}
                      onClick={() => {
                        setFilterSubject(ch.subject_id);
                        setFilterChapter(ch.id);
                        setPage(1);
                      }}
                      className={`cursor-pointer transition hover:bg-[var(--surface-3)] ${
                        active ? 'bg-[var(--accent-soft)]' : ''
                      }`}
                    >
                      <td className="px-3 py-1.5 text-[var(--text-2)]">
                        {subjectMap.get(ch.subject_id) ?? 'Subject'}
                      </td>
                      <td className="px-3 py-1.5 font-medium text-[var(--text)]">{ch.name}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-[var(--success-text)]">
                        {counts.easy}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-[var(--accent-text)]">
                        {counts.medium}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-[var(--danger-text)]">
                        {counts.hard}
                      </td>
                      <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{sum}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <form className={card + ' grid gap-3'} onSubmit={extractPreview}>
        <div>
          <h2 className="font-semibold">Upload chapter questions (.docx / .pdf)</h2>
          <p className="text-xs text-[var(--text-2)]">
            Upload 1, 2, or all 3 difficulty files (Easy, Medium, Hard) for a chapter at once. Supports scaling to 30,000+ questions across chapters cleanly without duplicates.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Label text="Subject">
            <select
              className={field}
              required
              value={uploadSubject}
              onChange={(event) => {
                setUploadSubject(event.target.value);
                setUploadChapter('');
                setPreviews([]);
              }}
            >
              <option value="">Choose a subject</option>
              {data?.subjects
                .filter((item) => matchesSubject(item.id, item.semester))
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </Label>
          <Label text="Chapter">
            <select
              className={field}
              required
              value={uploadChapter}
              disabled={!uploadSubject}
              onChange={(event) => {
                setUploadChapter(event.target.value);
                setPreviews([]);
              }}
            >
              <option value="">Choose a chapter</option>
              {data?.chapters
                .filter((item) => item.subject_id === uploadSubject)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </Label>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {DIFFICULTIES.map((diff) => (
            <Label
              key={diff}
              text={`${diff.charAt(0).toUpperCase() + diff.slice(1)} file (.docx / .pdf, max 4 MB)`}
            >
              <input
                className={field}
                type="file"
                accept=".docx,.pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf"
                onChange={(event) => {
                  const f = event.target.files?.[0] ?? null;
                  setUploadFiles((prev) => ({ ...prev, [diff]: f }));
                  setPreviews([]);
                }}
              />
            </Label>
          ))}
        </div>
        {selectedCoverage && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-[var(--accent)]">
              Easy: {selectedCoverage.easy}
            </span>
            <span className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-[var(--accent)]">
              Medium: {selectedCoverage.medium}
            </span>
            <span className="rounded-md border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-[var(--danger)]">
              Hard: {selectedCoverage.hard}
            </span>
          </div>
        )}
        <label className="flex items-center gap-2 text-xs text-[var(--text-2)]">
          <input
            type="checkbox"
            checked={replaceExisting}
            onChange={(event) => setReplaceExisting(event.target.checked)}
          />
          <span>Replace previously uploaded questions for the selected difficulty level(s)</span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className={primary}
            disabled={busy || !uploadSubject || !uploadChapter || !selectedFilesCount}
          >
            {busy
              ? progressText || 'Extracting…'
              : `Extract & preview ${
                  selectedFilesCount
                    ? `(${selectedFilesCount} file${selectedFilesCount === 1 ? '' : 's'})`
                    : 'questions'
                }`}
          </button>
          {previews.length > 0 && (
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => setPreviews([])}
            >
              Cancel preview
            </button>
          )}
        </div>
      </form>

      {previews.length > 0 && (
        <section className={card + ' grid gap-4 border-[var(--accent)]'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-[var(--accent-text)]">
                Preview: {totalPreviewQuestions} extracted questions across {previews.length} file
                {previews.length === 1 ? '' : 's'}
              </h2>
              <p className="text-xs text-[var(--text-2)]">
                Review extracted questions and click Approve &amp; save all to publish them immediately.
              </p>
            </div>
            <button
              type="button"
              className={primary}
              disabled={busy || !totalPreviewQuestions}
              onClick={() => void confirmImport()}
            >
              {busy ? progressText || 'Saving…' : `Approve & save all ${totalPreviewQuestions} questions`}
            </button>
          </div>
          {previews.map((group, gIdx) => (
            <div
              key={`${group.difficulty}-${gIdx}`}
              className="grid gap-2 rounded-lg border border-[var(--line)] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold capitalize text-[var(--accent-text)]">
                  {group.difficulty} · {group.fileName} ({group.questions.length} questions
                  {group.skippedCount ? `, ${group.skippedCount} skipped` : ''})
                </h3>
              </div>
              {group.warnings.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-[var(--warning-text)]">
                  {group.warnings.slice(0, 5).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
              <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {group.questions.map((item, idx) => (
                  <li
                    key={idx}
                    className="grid gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold">
                        {idx + 1}. {item.question}
                      </p>
                      <button
                        type="button"
                        className="shrink-0 text-xs text-[var(--danger)] hover:underline"
                        onClick={() =>
                          setPreviews((prev) =>
                            prev.map((p, pi) =>
                              pi === gIdx
                                ? { ...p, questions: p.questions.filter((_, qi) => qi !== idx) }
                                : p,
                            ),
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                    <ol className="space-y-0.5 text-xs">
                      {item.options.map((opt, oIdx) => (
                        <li
                          key={oIdx}
                          className={
                            oIdx === item.correct ? 'font-semibold text-[var(--accent-text)]' : 'text-[var(--text-2)]'
                          }
                        >
                          {String.fromCharCode(65 + oIdx)}. {opt}
                        </li>
                      ))}
                    </ol>
                    <p className="text-xs text-[var(--text-2)]">{item.explanation}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      <form className={card + ' grid gap-2'} onSubmit={generate}>
        <h2 className="font-semibold">Generate AI draft questions for review (optional)</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Label text="Subject">
            <select
              className={field}
              required
              value={subject}
              onChange={(event) => {
                setSubject(event.target.value);
                setChapter('');
              }}
            >
              <option value="">Choose a subject</option>
              {data?.subjects
                .filter((item) => matchesSubject(item.id, item.semester))
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </Label>
          <Label text="Chapter">
            <select
              className={field}
              value={chapter}
              onChange={(event) => setChapter(event.target.value)}
            >
              <option value="">Any published chapter</option>
              {data?.chapters
                .filter((item) => item.subject_id === subject)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </Label>
          <Label text="Topic">
            <select className={field} key={chapter} disabled={!chapter} name="topic">
              <option value="">Any published topic</option>
              {data?.topics
                .filter((item) => item.unit_id === chapter)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </Label>
          <Label text="Difficulty">
            <select className={field} name="difficulty" defaultValue="medium">
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </Label>
          <Label text="Target question count">
            <select className={field} name="count">
              <option>5</option>
              <option>10</option>
              <option>15</option>
            </select>
          </Label>
        </div>
        <button className={primary + ' justify-self-start'} disabled={busy || !subject}>
          {busy ? 'Working…' : 'Prepare drafts'}
        </button>
      </form>

      <section className={card + ' grid gap-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">
            Browse &amp; Manage Bank ({totalMatching.toLocaleString()} matching)
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => {
                setFilter('approved');
                setFilterSubject('');
                setFilterChapter('');
                setFilterDifficulty('');
                setSearchInput('');
                setAppliedSearch('');
                setPage(1);
              }}
            >
              Reset filters
            </button>
            <button type="button" className={button} disabled={busy} onClick={() => void refresh()}>
              Refresh bank
            </button>
            {hasBulkScope && totalMatching > 0 && (
              <button
                type="button"
                className="inline-flex min-h-9 items-center rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--danger-text)] transition hover:opacity-90 disabled:opacity-50"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      `Permanently delete ALL ${totalMatching.toLocaleString()} matching questions in this filtered view? This cannot be undone.`,
                    )
                  ) {
                    void change({
                      action: 'delete-scope',
                      status: filter || undefined,
                      subjectId: filterSubject || undefined,
                      subjectIds: semesterSubjects || undefined,
                      chapterId: filterChapter || undefined,
                      difficulty: filterDifficulty || undefined,
                      q: appliedSearch || undefined,
                      confirmed: true,
                    });
                  }
                }}
              >
                Delete all {totalMatching.toLocaleString()} matching
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <Label text="Subject">
            <select
              className={field}
              value={filterSubject}
              onChange={(event) => {
                setFilterSubject(event.target.value);
                setFilterChapter('');
                setPage(1);
              }}
            >
              <option value="">All subjects</option>
              {data?.subjects
                .filter((item) => matchesSubject(item.id, item.semester))
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </Label>
          <Label text="Chapter">
            <select
              className={field}
              value={filterChapter}
              onChange={(event) => {
                setFilterChapter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All chapters</option>
              {data?.chapters
                .filter((item) => (filterSubject ? item.subject_id === filterSubject : matchesSubject(item.subject_id, data.subjects.find((entry) => entry.id === item.subject_id)?.semester)))
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
          </Label>
          <Label text="Difficulty">
            <select
              className={field}
              value={filterDifficulty}
              onChange={(event) => {
                setFilterDifficulty(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All levels</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </Label>
          <Label text="Status">
            <select
              className={field}
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="approved">Approved</option>
              <option value="draft">Drafts awaiting review</option>
              <option value="retired">Retired</option>
              <option value="">All statuses</option>
            </select>
          </Label>
          <Label text="Per page">
            <select
              className={field}
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
            >
              <option value={25}>25 per page</option>
              <option value={50}>50 per page</option>
            </select>
          </Label>
        </div>

        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setAppliedSearch(searchInput.trim());
            setPage(1);
          }}
        >
          <input
            className={`${field} flex-1 min-w-48`}
            placeholder="Search question stem keywords…"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <button type="submit" className={button} disabled={busy}>
            Search
          </button>
          {appliedSearch && (
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => {
                setSearchInput('');
                setAppliedSearch('');
                setPage(1);
              }}
            >
              Clear
            </button>
          )}
        </form>
      </section>

      {data?.bank.length === 0 && <p className={card}>No questions match these filters.</p>}

      <ul className="space-y-2">
        {data?.bank.map((question, idx) => {
          const ch = chapterMap.get(question.chapter_id);
          const subjName = subjectMap.get(question.subject_id) ?? 'Subject';
          const num = (page - 1) * pageSize + idx + 1;
          return (
            <li key={question.id} className={card + ' grid gap-2'}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[var(--text-2)]">
                    #{num}
                  </span>
                  <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-medium text-[var(--accent-text)]">
                    {subjName}
                  </span>
                  <span className="rounded bg-[var(--surface-3)] px-2 py-0.5 text-[var(--text-2)]">
                    {ch?.name ?? 'Archived chapter'}
                  </span>
                  <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 capitalize text-[var(--accent)]">
                    {question.difficulty} · {question.status}
                  </span>
                </div>
                <span className="text-[var(--text-2)]">
                  {question.source.title}
                  {question.source.page ? ` · p.${question.source.page}` : ''}
                </span>
              </div>
              <h3 className="whitespace-pre-wrap break-words font-semibold">{question.question}</h3>
              <ol className="grid gap-1 text-sm sm:grid-cols-2">
                {question.options.map((item, index) => (
                  <li
                    key={index}
                    className={`rounded-md border px-2.5 py-1.5 ${
                      index === question.correct
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent-text)]'
                        : 'border-[var(--line)] bg-[var(--bg)] text-[var(--text-2)]'
                    }`}
                  >
                    {String.fromCharCode(65 + index)}. {item}
                  </li>
                ))}
              </ol>
              {question.explanation && (
                <p className="whitespace-pre-wrap break-words text-xs text-[var(--text-2)]">
                  <strong>Explanation:</strong> {question.explanation}
                </p>
              )}
              {question.evidence_excerpt && (
                <blockquote className="break-words border-l border-[var(--accent)] pl-2 text-xs text-[var(--text-2)]">
                  {question.evidence_excerpt}
                </blockquote>
              )}
              <div className="flex flex-wrap gap-2">
                {question.status === 'draft' && (
                  <button
                    className={primary}
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Approve this question after reviewing its answer and source?',
                        )
                      )
                        void change({ action: 'approve', id: question.id });
                    }}
                  >
                    Approve
                  </button>
                )}
                {question.status !== 'retired' && (
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Retire this question from future matches?'))
                        void change({ action: 'retire', id: question.id });
                    }}
                  >
                    Retire
                  </button>
                )}
                <button
                  type="button"
                  className="inline-flex min-h-8 items-center rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] transition hover:opacity-90 disabled:opacity-50"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Permanently delete this question? This cannot be undone.'))
                      void change({ action: 'delete', id: question.id, confirmed: true });
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {totalPages > 1 && (
        <nav
          aria-label="Question bank pagination"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-xs"
        >
          <span className="text-[var(--text-2)]">
            Page <strong className="text-[var(--text)]">{page}</strong> of{' '}
            <strong className="text-[var(--text)]">{totalPages}</strong> ({totalMatching.toLocaleString()} total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className={button}
              disabled={busy || page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className={button}
              disabled={busy || page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </nav>
      )}

      <section className={card + ' grid gap-2'}>
        <h2 className="font-semibold">Question reports</h2>
        {!data?.reports.length && <p className="text-sm text-[var(--text-2)]">No question reports.</p>}
        {data?.reports.map((report, index) => (
          <article
            className="rounded-lg border border-[var(--line)] p-2"
            key={report.battle_id + '-' + report.round + '-' + index}
          >
            <p className="break-words text-sm font-semibold">
              {report.question?.snapshot.question ?? 'Question ' + (report.round + 1)}
            </p>
            <p className="break-words text-sm text-[var(--text-2)]">{report.reason}</p>
            {report.question && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Retire this reported question?'))
                      void change({ action: 'retire', id: report.question?.question_id });
                  }}
                >
                  Retire question
                </button>
                <button
                  className="inline-flex min-h-8 items-center rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] transition hover:opacity-90 disabled:opacity-50"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Permanently delete this reported question?'))
                      void change({
                        action: 'delete',
                        id: report.question?.question_id,
                        confirmed: true,
                      });
                  }}
                >
                  Delete question
                </button>
              </div>
            )}
          </article>
        ))}
      </section>
    </section>
  );
}
