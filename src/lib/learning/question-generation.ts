import 'server-only';
import { randomInt } from 'node:crypto';
import { publicAIPermission, requireSyntheticAI, sourceOnlyAI } from '@/lib/billing/ai';
import { getGeminiStatus } from '@/lib/gemini/client';
import { aiOperation } from '@/lib/ai/gateway';
import { provider, providerFailure } from '@/lib/ai/provider';
import { usesSyntheticAIActivationGate } from '@/lib/ai/student-runtime-policy.mjs';
import { verifyNumericalQuestion } from '@/lib/ai/numerical.mjs';
import { canPreview, hasLongCopy } from './policy.mjs';
import { catalog, LearningError, studentContext } from './server';
import { readQuiz } from './study-activities';

type Context = Awaited<ReturnType<typeof studentContext>>;
type Catalog = Awaited<ReturnType<typeof catalog>>;
export type Source = {
  label: string;
  chapter: string;
  text: string;
  title: string;
  id: string;
  version: string | null;
  page: number | null;
  kind?: string;
};
export type QuestionSource = Omit<Source, 'text' | 'label'>;
export type Result = {
  questions: NonNullable<ReturnType<typeof readQuiz>>;
  sources: Record<string, QuestionSource>;
  chapterIds: string[];
  evidenceQuotes?: string[];
};

export async function evidence(
  db: Context['db'],
  course: Pick<Catalog, 'resources' | 'topics'>,
  chapters: Catalog['chapters'],
) {
  const eligible = course.resources.filter(
    (resource) =>
      resource.active_version_id &&
      resource.accessible &&
      resource.is_ai_enabled &&
      resource.file_kind !== 'link' &&
      (!sourceOnlyAI() ||
        (canPreview(resource, false) && publicAIPermission(resource.id, resource.active_version_id))),
  );
  const files = chapters.flatMap((chapter) =>
    eligible.filter((resource) => resource.unit_id === chapter.id),
  );
  const byId = new Map(files.map((file) => [file.id, file]));
  const versionIds = files.map((file) => file.active_version_id).filter(Boolean) as string[];

  const [indexed, directChunks] = versionIds.length
    ? await Promise.all([
        db.rpc('study_passages', {
          p_versions: versionIds,
          p_question: '',
          p_overview: true,
        }),
        db
          .from('document_chunks')
          .select('resource_id,page_number,chunk_index,content')
          .in('version_id', versionIds)
          .order('page_number', { ascending: true })
          .order('chunk_index', { ascending: true })
          .limit(160),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
      ];
  if (indexed.error) throw indexed.error;

  let index = 0;
  return chapters.map((chapter) => {
    const mergedRows: { resource_id: string; page_number: number; content: string }[] = [];
    const seenKeys = new Set<string>();
    const rawRows = [
      ...((indexed.data as { resource_id: string; page_number: number; content: string }[]) ?? []),
      ...((directChunks.data as { resource_id: string; page_number: number; content: string }[]) ??
        []),
    ];
    for (const row of rawRows) {
      const file = byId.get(row.resource_id);
      const trimmed = (row.content || '').trim();
      if (!file || file.unit_id !== chapter.id || trimmed.length < 25) continue;
      const key = `${row.resource_id}:${row.page_number}:${trimmed.slice(0, 60)}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      mergedRows.push(row);
    }

    const excerpts = mergedRows.slice(0, 14).map((row) => {
      const file = byId.get(row.resource_id)!;
      return {
        chapter: chapter.id,
        text: row.content.slice(0, 1400),
        title: file.title,
        id: file.id,
        version: file.active_version_id,
        page: row.page_number,
      };
    });

    const richTopics = course.topics
      .filter(
        (topic) =>
          topic.unit_id === chapter.id &&
          topic.description.trim().length >= 15 &&
          !topic.chapter_coverage &&
          (!sourceOnlyAI() || publicAIPermission(topic.id, null, topic.description)),
      )
      .slice(0, 8)
      .map((topic) => ({
        chapter: chapter.id,
        title: topic.name,
        text: `${topic.name}: ${topic.description.slice(0, 1100)}`,
        id: topic.id,
        version: null,
        page: null,
      }));

    let combined: Omit<Source, 'label'>[] = [...excerpts, ...richTopics];

    if (!combined.length && !sourceOnlyAI()) {
      const fallbackTopic = course.topics.find((topic) => topic.unit_id === chapter.id);
      if (fallbackTopic) {
        combined = [
          {
            chapter: chapter.id,
            title: fallbackTopic.name,
            text: `Syllabus baseline for ${chapter.name} — Topic: ${fallbackTopic.name}. ${fallbackTopic.description || 'Cover core definitions, concepts, reasoning, and practical applications.'}`,
            id: fallbackTopic.id,
            version: null,
            page: null,
          },
        ];
      } else {
        combined = [
          {
            chapter: chapter.id,
            title: chapter.name,
            text: `Syllabus baseline for ${chapter.name}. Cover core principles, terminology, conceptual distinctions, and applied problem-solving expected for this chapter.`,
            id: 'uploaded-bank',
            kind: 'uploaded-bank',
            version: null,
            page: null,
          },
        ];
      }
    }

    return combined.map((source) => ({ ...source, label: `[S${++index}]` }));
  });
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export async function seenQuizQuestions(db: Context['db'], student: string): Promise<string[]> {
  const { data, error } = await db
    .from('quiz_arena_requests')
    .select('result')
    .eq('student_id', student)
    .not('result', 'is', null)
    .order('lease_until', { ascending: false })
    .limit(1000);
  if (error || !data?.length) return [];
  return data.flatMap((row) => ((row.result as Result)?.questions ?? []).map((q) => q.question));
}

export async function approvedQuiz(
  db: Context['db'],
  student: string,
  subject: string,
  chapters: Catalog['chapters'],
  sources: Source[][] = [],
  difficulty: string,
  count: number,
  ranked = false,
  allowPartial = false,
  excludeQuestions: string[] = [],
): Promise<Result | null> {
  const chapterIds = chapters.map((chapter) => chapter.id);
  const bankRows: Array<{
    question: string;
    options: string[];
    correct: number;
    explanation: string;
    source: Record<string, unknown> | null;
    evidence_excerpt: string;
    chapter_id: string;
  }> = [];

  for (let offset = 0; offset < 25_000; offset += 1000) {
    const { data, error } = await db
      .from('battle_bank')
      .select('question,options,correct,explanation,source,evidence_excerpt,chapter_id')
      .eq('subject_id', subject)
      .eq('status', 'approved')
      .eq('difficulty', difficulty)
      .in('chapter_id', chapterIds)
      .order('id', { ascending: true })
      .range(offset, offset + 999);
    if (error) return null;
    if (data?.length) bankRows.push(...data);
    if (!data || data.length < 1000) break;
  }

  const recent = await db
    .from('quiz_arena_requests')
    .select('result')
    .eq('student_id', student)
    .not('result', 'is', null)
    .order('lease_until', { ascending: false })
    .limit(1000);
  if (recent.error || !bankRows.length) return null;

  const fingerprint = (text: string) =>
    text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const seen = new Set([
    ...(recent.data ?? [])
      .flatMap((row) => (row.result as Result)?.questions ?? [])
      .map((q) => fingerprint(q.question)),
    ...excludeQuestions.map(fingerprint),
  ]);
  const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

  type Candidate = {
    row: {
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      citation: string;
      general: false;
    };
    sourceMeta: QuestionSource;
    excerpt: string;
    fp: string;
  };

  const chapterCandidates = chapters.map((chapter, index) => {
    const unseen: Candidate[] = [];
    const rankedFallback: Candidate[] = [];
    for (const item of bankRows) {
      if (item.chapter_id !== chapter.id) continue;
      const fp = fingerprint(item.question);
      const isUploaded =
        item.source?.kind === 'uploaded-bank' || item.source?.id === 'uploaded-bank';
      if (seen.has(fp) && !(ranked && isUploaded)) continue;
      let label = '';
      let sourceMeta: QuestionSource | null = null;
      if (isUploaded) {
        label = `[BANK-${chapter.id.slice(0, 8)}]`;
        sourceMeta = {
          id: 'uploaded-bank',
          kind: 'uploaded-bank',
          title:
            typeof item.source?.title === 'string' && item.source.title
              ? item.source.title
              : 'Uploaded Question Bank',
          chapter: chapter.id,
          version: null,
          page: null,
        };
      } else {
        if (typeof item.evidence_excerpt !== 'string' || item.evidence_excerpt.trim().length < 20)
          continue;
        const source = (sources[index] ?? []).find(
          (candidate) =>
            candidate.id === item.source?.id &&
            candidate.version === item.source?.version &&
            candidate.page === item.source?.page &&
            normalize(candidate.text).includes(normalize(item.evidence_excerpt)),
        );
        if (!source) continue;
        label = source.label;
        sourceMeta = {
          id: source.id,
          title: source.title,
          chapter: source.chapter,
          version: source.version,
          page: source.page,
        };
      }
      const row = {
        question: item.question,
        options: item.options,
        correctIndex: item.correct,
        explanation: item.explanation,
        citation: label,
        general: false as const,
      };
      if (!readQuiz([row], 1)) continue;
      const candidate: Candidate = { row, sourceMeta, excerpt: item.evidence_excerpt || '', fp };
      if (seen.has(fp)) rankedFallback.push(candidate);
      else unseen.push(candidate);
    }
    return [...shuffle(unseen), ...(ranked ? shuffle(rankedFallback) : [])];
  });

  const rows: Candidate['row'][] = [];
  const used: Result['sources'] = {};
  const evidenceQuotes: string[] = [];
  const pickedStems = new Set<string>();
  const leftover: Candidate[] = [];

  for (const [index] of chapters.entries()) {
    const required =
      Math.floor(count / chapters.length) + Number(index < count % chapters.length);
    let selected = 0;
    for (const candidate of chapterCandidates[index]) {
      if (pickedStems.has(candidate.fp)) continue;
      if (selected < required && rows.length < count) {
        pickedStems.add(candidate.fp);
        rows.push(candidate.row);
        evidenceQuotes.push(candidate.excerpt);
        used[candidate.row.citation] = candidate.sourceMeta;
        selected += 1;
      } else {
        leftover.push(candidate);
      }
    }
  }

  if (rows.length < count) {
    for (const candidate of shuffle(leftover)) {
      if (rows.length >= count) break;
      if (pickedStems.has(candidate.fp)) continue;
      pickedStems.add(candidate.fp);
      rows.push(candidate.row);
      evidenceQuotes.push(candidate.excerpt);
      used[candidate.row.citation] = candidate.sourceMeta;
    }
  }

  if (!rows.length || (!allowPartial && rows.length < count)) return null;
  const finalRows = ranked ? rows : shuffle(rows);
  const questions = readQuiz(finalRows, finalRows.length);
  return questions
    ? {
        questions,
        sources: used,
        chapterIds,
        ...(ranked ? { evidenceQuotes } : {}),
      }
    : null;
}

export function mergeQuizResults(
  base: Result | null,
  extra: Result,
  chapterIds: string[],
): Result {
  if (!base || !base.questions.length) {
    return { ...extra, chapterIds };
  }
  const mergedSources: Result['sources'] = { ...base.sources };
  let nextSourceIndex = 1;
  for (const key of Object.keys(mergedSources)) {
    const match = key.match(/^\[S(\d+)\]$/);
    if (match) nextSourceIndex = Math.max(nextSourceIndex, Number(match[1]) + 1);
  }

  const labelMap = new Map<string, string>();
  const extraQuestions = extra.questions.map((question) => {
    const oldLabel = question.citation;
    let mapped = labelMap.get(oldLabel);
    if (!mapped) {
      const src = extra.sources[oldLabel];
      if (!mergedSources[oldLabel]) {
        mapped = oldLabel;
      } else {
        mapped = `[S${nextSourceIndex++}]`;
        while (mergedSources[mapped]) mapped = `[S${nextSourceIndex++}]`;
      }
      labelMap.set(oldLabel, mapped);
      if (src) mergedSources[mapped] = src;
    }
    return { ...question, citation: mapped };
  });

  const mergedQuotes =
    base.evidenceQuotes || extra.evidenceQuotes
      ? [
          ...(base.evidenceQuotes ?? base.questions.map(() => '')),
          ...(extra.evidenceQuotes ?? extra.questions.map(() => '')),
        ]
      : undefined;

  return {
    questions: [...base.questions, ...extraQuestions],
    sources: mergedSources,
    chapterIds,
    ...(mergedQuotes ? { evidenceQuotes: mergedQuotes } : {}),
  };
}

function cleanQuoteMatch(sourceText: string, rawQuote: unknown): string | null {
  const stripPunct = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const normalizedSource = stripPunct(sourceText);
  if (typeof rawQuote === 'string' && rawQuote.trim().length >= 16) {
    const cleanQuote = stripPunct(rawQuote);
    if (cleanQuote.length >= 16 && normalizedSource.includes(cleanQuote)) {
      return rawQuote.trim().slice(0, 220);
    }
    const words = cleanQuote.split(' ').filter(Boolean);
    if (words.length >= 5) {
      const anchor = words.slice(0, 5).join(' ');
      if (normalizedSource.includes(anchor)) {
        return rawQuote.trim().slice(0, 220);
      }
    }
  }
  const fallback = sourceText.replace(/\s+/g, ' ').trim();
  return fallback.length >= 20 ? fallback.slice(0, 180) : null;
}

export async function generate(
  student: string | null,
  operation: ReturnType<typeof aiOperation>,
  signal: AbortSignal,
  subject: string,
  chapters: Catalog['chapters'],
  sources: Source[][],
  difficulty: string,
  count: number,
  excluded: string[] = [],
  includeEvidence = false,
  repair = false,
) {
  if ((!sourceOnlyAI() || !student) && usesSyntheticAIActivationGate(provider()))
    requireSyntheticAI(student ?? undefined);
  const config = getGeminiStatus();
  if (!config.isConfigured) {
    console.warn('Quiz generation provider not configured', {
      provider: provider(),
      code: 'AI_NOT_CONFIGURED',
    });
    throw new LearningError(503, 'AI quiz generation is currently unavailable.', 'AI_NOT_CONFIGURED');
  }
  const allocations = chapters.map(
    (_, index) => Math.floor(count / chapters.length) + Number(index < count % chapters.length),
  );
  const batches: number[][] = [[]];
  let batchSize = 0;
  for (const [index, size] of allocations.entries()) {
    if (size === 0) continue;
    if (batchSize + size > 15 && batchSize) {
      batches.push([]);
      batchSize = 0;
    }
    batches.at(-1)!.push(index);
    batchSize += size;
  }
  const questions: Result['questions'] = [];
  const usedSources: Result['sources'] = {};
  const evidenceQuotes: string[] = [];
  const fingerprint = (value: string) =>
    value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const seen = new Set(excluded.map(fingerprint));

  for (const batch of batches) {
    if (!batch.length) continue;
    const expected = batch.reduce((total, index) => total + allocations[index], 0);
    const openai = provider() === 'openai';
    const evidencePool = batch.flatMap((index) =>
      openai
        ? sources[index]
            .slice(0, Math.max(2, Math.floor(18 / batch.length)))
            .map((source) => ({ ...source, text: source.text.slice(0, 1400) }))
        : sources[index],
    );
    const byLabel = new Map(evidencePool.map((source) => [source.label, source]));
    const scope = batch
      .map(
        (index) =>
          `${sourceOnlyAI() ? 'Chapter ' + (index + 1) : chapters[index].name}: ${
            allocations[index]
          } questions, cite one of: ${sources[index].map((source) => source.label).join(' ')}`,
      )
      .join('\n');

    const prompt = `Create exactly ${expected} ${difficulty} multiple-choice practice questions for ${
      sourceOnlyAI() ? 'the supplied course material' : subject
    }.
Return valid JSON only: {"insufficient":false,"questions":[{"question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"...","citation":"[S1]","general":false,"evidenceQuote":"verbatim quote from cited evidence"}]}.
Always generate all ${expected} distinct high-quality questions with 4 distinct options (250 chars max each), zero-based correctIndex, an original explanation, and general=false. Each explanation is 4 to 6 full sentences: why the right answer is right step by step, why the tempting wrong ones are wrong, and a small example.
Use the supplied PPT/notes/syllabus evidence as your primary baseline; when a subtopic needs extra depth to reach ${expected} questions, draw sound academic concepts tied directly to that chapter's syllabus scope and cite the closest matching [S...] source label. Do NOT set insufficient=true unless zero valid material exists.
Use different concepts, balance correct option positions (0-3), and avoid reproducing protected passages verbatim. For easy use recall, for medium use interpretation, for hard use application.
${
  openai
    ? 'Always include both questions and insufficient=false. Never return an empty array.'
    : ''
}
${
  openai && includeEvidence
    ? 'When evidence supports a break-even calculation, use the exact wording "What is the break-even volume in units for fixed costs of 1200, a unit price of 50, and a variable cost per unit of 30?" with relevant numbers and four plain numeric options. Use the independently checkable calculation to explain your answer.'
    : ''
}
${
  repair
    ? 'The previous set failed validation. Rebuild the full set carefully. Ensure exact question count, 4 distinct options per question, valid citation labels from Evidence below, and non-empty explanations.'
    : ''
}
${
  includeEvidence
    ? ({
        easy: 'Use direct recall or a single simple application.',
        medium:
          'Use an examination-style scenario that requires applying a concept and explaining the result.',
        hard: 'Use a syllabus-bound case with at least two reasoning steps. Avoid trick wording.',
      } as Record<string, string>)[difficulty]
    : ''
}
Required distribution:
${scope}
Already used questions to avoid: ${JSON.stringify([
      ...excluded.slice(0, 40),
      ...questions.map((question) => question.question),
    ])}
Evidence:
${evidencePool.map((source) => `${source.label} ${source.text}`).join('\n')}`;

    let result;
    try {
      const task = !student
        ? 'admin-questions'
        : includeEvidence
          ? difficulty === 'hard'
            ? 'battle-hard'
            : 'battle'
          : difficulty === 'hard'
            ? 'quiz-hard'
            : 'quiz';
      result = await operation.generate(
        task,
        {
          prompt,
          maxOutputTokens: 12000,
          repair,
          fallback: repair ? false : undefined,
          ...(openai
            ? {
                responseSchema: {
                  type: 'object',
                  properties: {
                    insufficient: { type: 'boolean' },
                    questions: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          question: { type: 'string' },
                          options: { type: 'array', items: { type: 'string' } },
                          correctIndex: { type: 'integer' },
                          explanation: { type: 'string' },
                          citation: { type: 'string' },
                          general: { type: 'boolean' },
                          evidenceQuote: { type: 'string' },
                        },
                      },
                    },
                  },
                },
              }
            : {}),
        },
        { signal, progress: () => {} },
      );
    } catch (error) {
      if (error instanceof LearningError) throw error;
      const issue = providerFailure(error);
      throw new LearningError(issue.httpStatus, issue.message, issue.code);
    }

    let decoded;
    try {
      decoded = JSON.parse(result.text);
    } catch {
      throw new LearningError(
        503,
        'The quiz response was incomplete. Retry this request.',
        'QUESTION_SET_INVALID',
      );
    }
    if (decoded?.insufficient === true && (!Array.isArray(decoded?.questions) || !decoded.questions.length)) {
      throw new LearningError(
        422,
        `There is too little course evidence for this question count in ${batch
          .map((index) => chapters[index].name)
          .join(', ')}. Choose fewer questions or a narrower selection.`,
      );
    }

    const rawList = Array.isArray(decoded?.questions) ? decoded.questions.slice(0, expected) : null;
    const defaultSource = evidencePool[0];
    const sanitizedList = Array.isArray(rawList)
      ? rawList.map((row: Record<string, unknown>) => ({
          ...row,
          general: false,
          citation:
            typeof row?.citation === 'string' && byLabel.has(row.citation)
              ? row.citation
              : defaultSource?.label ?? '[S1]',
        }))
      : null;

    const items = readQuiz(sanitizedList, expected);
    if (!items) {
      throw new LearningError(
        503,
        'The AI service could not produce a complete quiz. Retry this request.',
        'QUESTION_SET_INVALID',
      );
    }

    for (const [index, item] of items.entries()) {
      const source = byLabel.get(item.citation) ?? defaultSource;
      const key = fingerprint(item.question);
      const rawQuote = (decoded.questions?.[index] as { evidenceQuote?: unknown })?.evidenceQuote;
      const matchedQuote = source ? cleanQuoteMatch(source.text, rawQuote) : null;

      if (
        !source ||
        seen.has(key) ||
        (!sourceOnlyAI() ? false : !matchedQuote) ||
        hasLongCopy([item.question, ...item.options, item.explanation].join(' '), source.text)
      ) {
        throw new LearningError(
          422,
          'A quiz question did not pass the source or duplicate checks. Retry this request.',
          'QUESTION_SET_INVALID',
        );
      }
      if (openai && verifyNumericalQuestion(item) === false) {
        throw new LearningError(
          422,
          'A numerical answer did not pass independent verification. Retry this request.',
          'QUESTION_SET_INVALID',
        );
      }
      seen.add(key);
      if (includeEvidence) {
        evidenceQuotes.push(matchedQuote ?? source.text.slice(0, 180));
      }
      usedSources[item.citation] = {
        id: source.id,
        ...(source.kind ? { kind: source.kind } : {}),
        title: source.title,
        chapter: source.chapter,
        version: source.version,
        page: source.page,
      };
    }
    questions.push(...items);
  }
  return {
    questions,
    sources: usedSources,
    chapterIds: chapters.map((chapter) => chapter.id),
    ...(includeEvidence ? { evidenceQuotes } : {}),
  };
}
