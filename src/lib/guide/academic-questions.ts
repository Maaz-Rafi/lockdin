import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { FULL_EXPLANATION } from '@/lib/ai/full-answer.mjs';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { logActivity } from '@/lib/learning/activity-log';
import {
  buildQuestionFingerprint,
  buildQuestionSpecificHints,
  coverEveryTopic,
  selectBalancedQuestionRows,
  validateQuestionRelevance,
} from './session-machine.mjs';
import { validateQuestionScopeAndHints } from './question-quality';
import { runHybridGuideJson } from './hybrid-ai';
import {
  estimateMarking,
  isNonAnswer,
  MARKING_INSTRUCTIONS,
  markingPoints,
  maxMarksFor,
  readMarking,
  type Marking,
} from './answer-marking.mjs';

export type AcademicDifficulty = 'easy' | 'medium' | 'hard' | 'exam_killer';

export type AcademicAnswerType =
  | 'mcq'
  | 'multi_select'
  | 'numeric'
  | 'symbolic_expression'
  | 'quadratic_equation'
  | 'matrix_grid'
  | 'vector_tuple'
  | 'math_table'
  | 'step_math'
  | 'matching_ordering'
  | 'short_answer';

export interface AcademicQuestionMetadata {
  questionId: string;
  subjectId: string;
  chapterId: string | null;
  topicId: string | null;
  topicTitle: string;
  difficulty: AcademicDifficulty;
  questionType: AcademicAnswerType;
  answerType: AcademicAnswerType;
  prompt: string;
  options?: string[];
  correctIndex?: number;
  correctIndices?: number[];
  expectedNumber?: string;
  expectedExpression?: string;
  expectedMatrix?: Array<Array<string | number>>;
  expectedVector?: Array<string | number>;
  expectedTable?: Array<Array<string | number>>;
  expectedOrder?: string[];
  answerSchema?: {
    rows?: number;
    cols?: number;
    columnHeaders?: string[];
    rowHeaders?: string[];
    variables?: string[];
    unitLabel?: string;
    matchingLeft?: string[];
    matchingRight?: string[];
    stepLabels?: string[];
  };
  tolerance?: number;
  keywords?: string[];
  explanation: string;
  workedSolution: string[];
  hintLadder: string[];
  hint?: string;
  sourceLabel: string;
  beyondNotes?: boolean;
  validationMethod: string;
  markingRubric?: { criteria?: string[]; maxMarks?: number };
  index: number;
  total: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

function normalizeBankRow(
  row: Record<string, unknown>,
  topicTitle: string,
  index: number,
  total: number,
): AcademicQuestionMetadata {
  const src = row.source && typeof row.source === 'object' ? (row.source as Record<string, unknown>) : {};
  const schema =
    row.answer_schema && typeof row.answer_schema === 'object'
      ? (row.answer_schema as AcademicQuestionMetadata['answerSchema'])
      : {};
  const answerType = String(row.answer_type || row.question_type || 'mcq') as AcademicAnswerType;
  const rawHintLadder = Array.isArray(row.hint_ladder)
    ? row.hint_ladder.map(String).filter(Boolean)
    : [];
  const workedSolution = Array.isArray(row.worked_solution)
    ? row.worked_solution.map(String).filter(Boolean)
    : [String(row.explanation || 'Review the cited syllabus section.')];
  const prompt = String(row.question);
  const explanation = String(row.explanation || workedSolution[0] || '');
  const hintLadder = buildQuestionSpecificHints({
    prompt,
    workedSolution,
    explanation,
    topicTitle,
    existingHints: rawHintLadder,
  });

  const srcLabel =
    typeof src.label === 'string'
      ? src.label
      : typeof src.title === 'string'
        ? src.title
        : 'Approved course bank';

  return {
    questionId: String(row.id),
    subjectId: String(row.subject_id),
    chapterId: row.chapter_id ? String(row.chapter_id) : null,
    topicId: row.topic_id ? String(row.topic_id) : null,
    topicTitle,
    difficulty: (row.difficulty as AcademicDifficulty) || 'hard',
    questionType: answerType,
    answerType,
    prompt,
    options: Array.isArray(row.options) ? row.options.map(String) : undefined,
    correctIndex: typeof row.correct === 'number' ? row.correct : Number(row.correct ?? 0),
    expectedNumber: typeof schema?.unitLabel === 'string' ? undefined : undefined,
    answerSchema: schema,
    explanation,
    workedSolution,
    hintLadder,
    hint: hintLadder[0],
    sourceLabel: srcLabel,
    beyondNotes: Boolean(src.beyondNotes),
    validationMethod: String(row.validation_method || 'exact_choice'),
    markingRubric:
      row.marking_rubric && typeof row.marking_rubric === 'object'
        ? (row.marking_rubric as AcademicQuestionMetadata['markingRubric'])
        : undefined,
    index,
    total,
  };
}

/**
 * Retrieves questions STRICTLY constrained to (subjectId, chapterId/unitId, approved topicIds).
 * Never falls back across unrelated chapters!
 */
export async function fetchStrictChapterQuestions(params: {
  db: SupabaseClient;
  studentId: string;
  subjectId: string;
  subjectName: string;
  unitId: string | null;
  topicId: string | null;
  topicTitle: string;
  passages: string[];
  citations: Array<{ title: string; pageNumber?: number | null }>;
  difficulty?: AcademicDifficulty;
  limit?: number;
  /** A quiz over several topics. Questions are drawn from these topics only and tagged with theirs. */
  topics?: Array<{ id: string; title: string }>;
  /** What the real exam looks like for this subject. */
  profile?: 'mcq' | 'written' | 'mixed';
  /** The exam, semester and subject the questions must stay inside. */
  scope?: string;
  /** Preparing for one exam: a question that does not say which topic it tests might not be in it. */
  examOnly?: boolean;
}): Promise<AcademicQuestionMetadata[]> {
  const {
    db,
    studentId,
    subjectId,
    subjectName,
    unitId,
    topicId,
    topicTitle,
    passages,
    citations,
    difficulty = 'hard',
    limit = 3,
  } = params;
  const topics = params.topics ?? [];
  const titleById = new Map(topics.map((t) => [t.id, t.title]));
  const focusIds = topics.length ? topics.map((t) => t.id).filter(isUuid) : isUuid(topicId) ? [topicId] : [];

  // 1. Collect all valid topic IDs within this chapter to allow topic_questions joins cleanly
  let chapterTopicIds: string[] = [];
  if (isUuid(unitId)) {
    const { data: unitTopics } = await db
      .from('topics')
      .select('id')
      .eq('unit_id', unitId)
      .in('status', ['approved', 'published']);
    chapterTopicIds = (unitTopics ?? []).map((t) => String(t.id));
  } else {
    chapterTopicIds = focusIds;
  }

  // 2. Check topic_questions join links for this topic or chapter
  let linkedQuestionIds: string[] = [];
  const lookupTopicIds = focusIds.length ? focusIds : chapterTopicIds;
  if (lookupTopicIds.length > 0) {
    const { data: tqRows } = await db
      .from('topic_questions')
      .select('question_id')
      .in('topic_id', lookupTopicIds)
      .eq('status', 'approved')
      .limit(24);
    linkedQuestionIds = (tqRows ?? []).map((r) => String(r.question_id));
  }

  // 3. Query battle_bank strictly inside (subjectId + unitId OR topic_questions inside chapter)
  const bankCandidates = new Map<string, Record<string, unknown>>();

  if (linkedQuestionIds.length > 0) {
    const { data: linkedBank } = await db
      .from('battle_bank')
      .select(
        'id, subject_id, chapter_id, topic_id, difficulty, question, options, correct, explanation, source, status, question_type, answer_type, answer_schema, validation_method, marking_rubric, hint_ladder, worked_solution',
      )
      .eq('subject_id', subjectId)
      .eq('status', 'approved')
      .in('id', linkedQuestionIds);
    for (const r of linkedBank ?? []) {
      bankCandidates.set(String(r.id), r as Record<string, unknown>);
    }
  }

  if (isUuid(unitId)) {
    const { data: chapterBank } = await db
      .from('battle_bank')
      .select(
        'id, subject_id, chapter_id, topic_id, difficulty, question, options, correct, explanation, source, status, question_type, answer_type, answer_schema, validation_method, marking_rubric, hint_ladder, worked_solution',
      )
      .eq('subject_id', subjectId)
      .eq('chapter_id', unitId)
      .eq('status', 'approved')
      .limit(focusIds.length ? 120 : 40);
    for (const r of chapterBank ?? []) {
      bankCandidates.set(String(r.id), r as Record<string, unknown>);
    }
  } else if (focusIds.length) {
    const { data: directTopicBank } = await db
      .from('battle_bank')
      .select(
        'id, subject_id, chapter_id, topic_id, difficulty, question, options, correct, explanation, source, status, question_type, answer_type, answer_schema, validation_method, marking_rubric, hint_ladder, worked_solution',
      )
      .eq('subject_id', subjectId)
      .in('topic_id', focusIds)
      .eq('status', 'approved')
      .limit(200);
    for (const r of directTopicBank ?? []) {
      bankCandidates.set(String(r.id), r as Record<string, unknown>);
    }
  }

  // 4. Filter EVERY candidate through strict relevance validator & log any mismatch
  const verifiedRows: Record<string, unknown>[] = [];
  const untaggedRows: Record<string, unknown>[] = [];
  for (const row of bankCandidates.values()) {
    const check = validateQuestionRelevance({
      question: row,
      expectedSubjectId: subjectId,
      expectedChapterId: unitId,
      allowedTopicIds: chapterTopicIds,
    });
    if (check.valid) {
      // A check on one topic must never quietly test a different one.
      const rowTopic = row.topic_id ? String(row.topic_id) : null;
      const onTopic =
        !focusIds.length ||
        linkedQuestionIds.includes(String(row.id)) ||
        (rowTopic !== null && focusIds.includes(rowTopic));
      if (onTopic) verifiedRows.push(row);
      else if (!rowTopic) untaggedRows.push(row);
    } else {
      await logActivity(db, {
        userId: studentId,
        feature: 'guide_mode',
        action: 'question:rejected_mismatch',
        status: 'blocked_limit',
        summary: `Rejected off-chapter question (${check.reason})`.slice(0, 120),
        metadata: { questionId: String(row.id), reason: String(check.reason) },
      });
    }
  }

  // 5. Read student_question_ledger so previously seen questions NEVER repeat across assessments
  const scopeKey = isUuid(unitId) ? `${subjectId}:${unitId}` : subjectId;
  const seenFingerprints = new Set<string>();
  const recentSeenPrompts: string[] = [];
  try {
    const { data: ledgerRows } = await db
      .from('student_question_ledger')
      .select('question_fingerprint')
      .eq('user_id', studentId)
      .eq('scope_key', scopeKey)
      .order('last_seen_at', { ascending: false })
      .limit(120);
    for (const lr of ledgerRows ?? []) {
      const fp = String(lr.question_fingerprint || '');
      if (fp) seenFingerprints.add(fp);
    }
  } catch {
    // Stage 4 ledger table may not be applied yet cleanly
  }

  // A quiz over several topics gives each one a fair share, so no topic is skipped.
  const share = topics.length > 1 ? Math.max(1, Math.floor(limit / topics.length)) : limit;
  const groups =
    topics.length > 1
      ? topics.map((t) => verifiedRows.filter((r) => String(r.topic_id) === t.id))
      : [verifiedRows];
  const pickedFromBank = groups
    .flatMap((rows) => selectBalancedQuestionRows({ rows, limit: share, targetDifficulty: difficulty, seenFingerprints }))
    .slice(0, limit);

  const results: AcademicQuestionMetadata[] = pickedFromBank.map((r, idx) =>
    normalizeBankRow(r, titleById.get(String(r.topic_id)) ?? topicTitle, idx + 1, limit),
  );
  for (const r of results) {
    recentSeenPrompts.push(r.prompt.slice(0, 90));
    seenFingerprints.add(buildQuestionFingerprint(r.prompt));
  }

  const coveredIds = new Set(results.map((r) => r.topicId));
  const uncovered = topics.filter((t) => !coveredIds.has(t.id));

  // 6. Top up strictly from chapter materials via OpenAI Responses API if bank < limit
  if (results.length < limit && (topics.length < 2 || uncovered.length > 0)) {
    const generated = await generateChapterExamQuestions({
      db,
      studentId,
      subjectId,
      subjectName,
      chapterId: unitId,
      topicId,
      topicTitle,
      passages,
      citations,
      difficulty,
      count: limit - results.length,
      excludePrompts: recentSeenPrompts,
      topics: uncovered.length ? uncovered : topics,
      profile: params.profile,
      scope: params.scope,
    });
    for (const g of generated) {
      const fp = buildQuestionFingerprint(g.prompt);
      if (fp && !seenFingerprints.has(fp)) {
        seenFingerprints.add(fp);
        results.push(g);
      }
    }
  }

  // 7. Still short: more approved questions on these topics, then chapter questions that carry no topic tag.
  // A quiz over chosen topics leaves the untagged ones out: they may test something that was never taught.
  const spareRows = topics.length > 1 || params.examOnly ? [verifiedRows] : [verifiedRows, untaggedRows];
  for (const rows of spareRows) {
    if (results.length >= limit) break;
    const spare = selectBalancedQuestionRows({
      rows,
      limit: limit - results.length,
      targetDifficulty: difficulty,
      seenFingerprints,
    });
    for (const r of spare) {
      const q = normalizeBankRow(r, titleById.get(String(r.topic_id)) ?? topicTitle, results.length + 1, limit);
      seenFingerprints.add(buildQuestionFingerprint(q.prompt));
      results.push(q);
    }
  }
  // 8. Nearly everything was already seen: a repeat beats an empty quiz, or passing on a single question.
  const repeatsFor = (rows: Record<string, unknown>[], count: number) =>
    selectBalancedQuestionRows({
      rows,
      limit: count,
      targetDifficulty: 'easy',
      seenFingerprints: new Set(results.map((q) => buildQuestionFingerprint(q.prompt))),
    }).map((r) => normalizeBankRow(r, titleById.get(String(r.topic_id)) ?? topicTitle, 1, limit));
  const fewest = Math.min(3, limit);
  if (results.length < fewest) {
    results.push(...repeatsFor(spareRows.find((rows) => rows.length) ?? [], fewest - results.length));
  }
  if (results.length === 0 && topics.length < 2) results.push(writtenPracticeQuestion(params));

  // 9. Every topic that was taught gets tested, with a repeat or a written question if that is all there is.
  const covered =
    topics.length > 1
      ? coverEveryTopic({
          questions: results,
          topics,
          limit,
          makeQuestion: (t) =>
            repeatsFor(verifiedRows.filter((r) => String(r.topic_id) === t.id), 1)[0] ??
            writtenPracticeQuestion({ ...params, topicId: t.id, topicTitle: t.title }),
        })
      : results;

  const finalResults = covered
    .filter((q) => {
      const check = validateQuestionScopeAndHints({
        expectedChapterId: isUuid(unitId) ? unitId : null,
        questionChapterId: q.chapterId ?? null,
        hintLadder: q.hintLadder ?? [],
      });
      return check.ok;
    })
    .slice(0, limit)
    .map((q, idx, arr) => ({
      ...q,
      // In a quiz over several topics, show which one each question is about.
      topicTitle: (topics.length > 1 && titleById.get(String(q.topicId))) || q.topicTitle,
      index: idx + 1,
      total: arr.length,
    }));

  // Record delivered questions in ledger so subsequent checks/tests serve fresh problems
  if (finalResults.length > 0) {
    try {
      const nowIso = new Date().toISOString();
      await db.from('student_question_ledger').upsert(
        finalResults
          .map((q) => ({
            user_id: studentId,
            subject_id: subjectId,
            chapter_id: isUuid(unitId) ? unitId : null,
            topic_id: isUuid(topicId) ? topicId : null,
            scope_key: scopeKey,
            question_id: q.questionId,
            question_fingerprint: buildQuestionFingerprint(q.prompt),
            last_seen_at: nowIso,
          }))
          .filter((row) => row.question_fingerprint.length > 0),
        { onConflict: 'user_id,scope_key,question_fingerprint' },
      );
    } catch {
      // Non-fatal prior to migration
    }
  }

  return finalResults;
}

async function generateChapterExamQuestions(params: {
  db: SupabaseClient;
  studentId: string;
  subjectId: string;
  subjectName: string;
  chapterId: string | null;
  topicId: string | null;
  topicTitle: string;
  passages: string[];
  citations: Array<{ title: string; pageNumber?: number | null }>;
  difficulty: AcademicDifficulty;
  count: number;
  excludePrompts?: string[];
  topics?: Array<{ id: string; title: string }>;
  /** What the real exam looks like for this subject. */
  profile?: 'mcq' | 'written' | 'mixed';
  /** The exam, semester and subject the questions must stay inside. */
  scope?: string;
  /** Preparing for one exam: a question that does not say which topic it tests might not be in it. */
  examOnly?: boolean;
}): Promise<AcademicQuestionMetadata[]> {
  const asked = params.topics ?? [];
  // Name the real topics: the quiz title ("your 3 topics") tells the model nothing.
  const scopeTitle = asked.length ? asked.map((t) => t.title).join(', ') : params.topicTitle;
  const aiStatus = await getStudentAIAvailability(params.db, params.studentId);
  const hasAnyKey = Boolean(process.env.OPENAI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim());

  if (aiStatus.enabled && hasAnyKey) {
    try {
      const hasPassages = params.passages.length > 0;
      const contextText = hasPassages
        ? `CHAPTER-SCOPED MATERIALS:\n${params.passages.join('\n\n').slice(0, 14000)}`
        : `No extracted chunks matched directly for "${scopeTitle}". Set beyondNotes=true and create rigorous ${params.difficulty}-level TAPMI BBA exam problems strictly inside this exact topic.`;

      const avoidClause =
        params.excludePrompts && params.excludePrompts.length > 0
          ? `\nDO NOT repeat or closely paraphrase any of these already-used stems: ${params.excludePrompts.join(' | ')}`
          : '';

      const mixed = asked.length > 1 ? asked : [];
      const topicClause = mixed.length
        ? `\nSpread the questions evenly over these topics and set "topicNumber" on each one: ${mixed.map((t, n) => `${n + 1}. ${t.title}`).join('; ')}.`
        : '';

      const schemaInstruction = `Generate ${params.count} rigorous examination-grade question(s) (mix ~60% medium, ~40% hard — NO trivial warm-ups) STRICTLY for subject "${params.subjectName}" and chapter/topic "${scopeTitle}". NEVER borrow questions from any other chapter or topic!${topicClause}${avoidClause}
${params.profile === 'written' ? 'About half "short_answer", the rest "mcq".' : params.profile === 'mixed' ? 'Mostly "mcq", plus one or two "short_answer".' : 'Mostly "mcq" and "numeric". At most one "short_answer".'} Every mcq has exactly one correct option. Keep each question under 60 words. The worked solution shows every step on its own line with the reason for it, however many steps that takes.
Return ONLY valid JSON:
{
  "questions": [
    {
      ${mixed.length ? '"topicNumber": 1,\n      ' : ''}"answerType": "mcq" | "numeric" | "symbolic_expression" | "quadratic_equation" | "matrix_grid" | "step_math" | "short_answer",
      "prompt": "Complete problem statement with LaTeX ($...$ / $$...$$) where math helps",
      "options": ["..."] (required if answerType is mcq, 4 plausible options),
      "correctIndex": 0 (if mcq),
      "expectedNumber": "12.5" (if numeric or step_math),
      "expectedExpression": "x^2 - 5x + 6 = 0" (if symbolic_expression or quadratic_equation),
      "expectedMatrix": [[1,2],[3,4]] (if matrix_grid),
      "answerSchema": { "rows": 2, "cols": 2, "variables": ["x"] },
      "keywords": ["..."] (if short_answer),
      "hintLadder": ["Specific Hint 1 tailored to the numbers/terms in this exact problem", "Specific Hint 2 naming the next step without giving away the answer"],
      "workedSolution": ["Step 1: ...", "Step 2: ...", "Final takeaway: ..."],
      "explanation": "${FULL_EXPLANATION}",
      "sourceLabel": "${params.citations[0] ? `${params.citations[0].title}${params.citations[0].pageNumber ? `, slide ${params.citations[0].pageNumber}` : ''}` : hasPassages ? 'Chapter course materials' : 'Beyond your notes'}",
      "beyondNotes": ${!hasPassages}
    }
  ]
}`;

      const generated = await runHybridGuideJson<{ questions?: Array<Record<string, unknown>> }>({
        db: params.db,
        studentId: params.studentId,
        feature: 'guide_mode',
        task: 'quiz',
        preferredTier: 'flash',
        instructions:
          'You are an academic BBA examination setter and strict mathematical critic. Double-check every arithmetic step, determinant, derivative, or case logic against your worked solution before emitting JSON. Never leak unrelated chapters or generic placeholder hints.',
        input: `${params.scope ? `${params.scope}\n\n` : ''}${contextText}\n\n${schemaInstruction}`,
        maxOutputTokens: Math.min(14000, 1600 + params.count * 1200),
        timeoutMs: 90000,
        salvageKey: 'questions',
      });
      if (generated) {
        const items = (generated.data.questions ?? []).filter(isUsableGeneratedQuestion);
        if (items.length > 0) {
          await logActivity(params.db, {
            userId: params.studentId,
            feature: 'guide_mode',
            action: 'question:chapter_generate',
            status: 'completed',
            summary: `Generated ${items.length} ${params.difficulty} question(s) for ${scopeTitle}`.slice(0, 120),
            metadata: { tokens: generated.totalTokens, provider: generated.provider, model: generated.model },
          });

          const topicOf = (q: Record<string, unknown>) =>
            asked.length > 1 ? asked[Number(q.topicNumber) - 1] : asked[0];
          // With several topics, a question that does not say which one it tests cannot be scored fairly.
          const usable = asked.length > 1 ? items.filter((q) => topicOf(q)) : items;
          return usable.slice(0, params.count).map((q, idx) => {
            const topic = topicOf(q);
            const aType = String(q.answerType || 'short_answer') as AcademicAnswerType;
            const worked = Array.isArray(q.workedSolution) ? q.workedSolution.map(String) : [String(q.explanation || '')];
            const hints = buildQuestionSpecificHints({
              prompt: String(q.prompt),
              workedSolution: worked,
              explanation: String(q.explanation || ''),
              topicTitle: topic?.title ?? scopeTitle,
              existingHints: Array.isArray(q.hintLadder) ? q.hintLadder.map(String) : [],
            });
            return {
              questionId: `gen-${randomUUID()}`,
              subjectId: params.subjectId,
              chapterId: params.chapterId,
              topicId: topic?.id ?? params.topicId,
              topicTitle: topic?.title ?? scopeTitle,
              difficulty: params.difficulty,
              questionType: aType,
              answerType: aType,
              prompt: String(q.prompt),
              options: Array.isArray(q.options) ? q.options.map(String) : undefined,
              correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : undefined,
              expectedNumber:
                typeof q.expectedNumber === 'string' || typeof q.expectedNumber === 'number'
                  ? String(q.expectedNumber)
                  : undefined,
              expectedExpression: typeof q.expectedExpression === 'string' ? q.expectedExpression : undefined,
              expectedMatrix: Array.isArray(q.expectedMatrix)
                ? (q.expectedMatrix as Array<Array<string | number>>)
                : undefined,
              answerSchema:
                q.answerSchema && typeof q.answerSchema === 'object'
                  ? (q.answerSchema as AcademicQuestionMetadata['answerSchema'])
                  : undefined,
              keywords: Array.isArray(q.keywords) ? q.keywords.map(String) : undefined,
              explanation: String(q.explanation || worked.join(' ')),
              workedSolution: worked,
              hintLadder: hints,
              hint: hints[0],
              sourceLabel: String(q.sourceLabel || 'Chapter materials'),
              beyondNotes: Boolean(q.beyondNotes || !hasPassages),
              validationMethod: aType === 'mcq' ? 'exact_choice' : aType === 'short_answer' ? 'rubric' : 'deterministic',
              index: idx + 1,
              total: params.count,
            };
          });
        }
      }
    } catch {
      // The caller falls back to the approved bank
    }
  }
  return [];
}

/** A generated question is only shown when it can actually be answered and marked. */
function isUsableGeneratedQuestion(q: Record<string, unknown>): boolean {
  if (typeof q.prompt !== 'string' || q.prompt.trim().length <= 15) return false;
  const type = String(q.answerType || '');
  if (type === 'mcq') {
    const options = Array.isArray(q.options) ? q.options.map((o) => String(o).trim()) : [];
    const index = q.correctIndex;
    return (
      options.length >= 2 &&
      options.every(Boolean) &&
      new Set(options.map((o) => o.toLowerCase())).size === options.length &&
      Number.isInteger(index) &&
      Number(index) >= 0 &&
      Number(index) < options.length
    );
  }
  if (type === 'numeric' || type === 'step_math') return /\d/.test(String(q.expectedNumber ?? ''));
  if (type === 'symbolic_expression' || type === 'quadratic_equation')
    return typeof q.expectedExpression === 'string' && q.expectedExpression.trim().length > 0;
  if (type === 'matrix_grid') return Array.isArray(q.expectedMatrix) && Array.isArray(q.expectedMatrix[0]);
  return type === 'short_answer';
}

/** Last resort: one written question about the topic, marked against what a strong answer contains. */
function writtenPracticeQuestion(params: {
  subjectId: string;
  unitId: string | null;
  topicId: string | null;
  topicTitle: string;
  passages: string[];
  citations: Array<{ title: string; pageNumber?: number | null }>;
  difficulty?: AcademicDifficulty;
}): AcademicQuestionMetadata {
  const keywords = params.topicTitle
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 4)
    .slice(0, 3);

  const t = params.topicTitle;
  return {
    questionId: `synth-${randomUUID()}`,
    subjectId: params.subjectId,
    chapterId: params.unitId,
    topicId: params.topicId,
    topicTitle: t,
    difficulty: params.difficulty ?? 'medium',
    questionType: 'short_answer',
    answerType: 'short_answer',
    prompt: `In your own words: what is **${t}**, what has to be true for it to work, and where would a business actually use it?`,
    keywords,
    explanation: `A strong answer defines ${t}, states one condition or formula, and finishes with a business example.`,
    workedSolution: [
      `Define ${t} in one clear sentence, using the word from your syllabus.`,
      'State the formula or the condition that has to hold.',
      'Finish with one real business situation where it changes a decision.',
    ],
    hintLadder: [
      `Start with "${t} is…" and finish the sentence as if explaining it to a younger cousin.`,
      'Now add one condition or formula, then one shop, brand or price example.',
    ],
    hint: `Start with "${t} is…" and finish the sentence as if explaining it to a younger cousin.`,
    sourceLabel: params.citations[0]
      ? `${params.citations[0].title}${params.citations[0].pageNumber ? `, slide ${params.citations[0].pageNumber}` : ''}`
      : 'Practice question',
    beyondNotes: params.passages.length === 0,
    validationMethod: 'rubric',
    index: 1,
    total: 1,
  };
}

/** Marks a written answer like an examiner. Falls back to an honest rough estimate when AI cannot. */
export async function markWrittenAnswer(params: {
  db: SupabaseClient;
  studentId: string;
  question: Pick<
    AcademicQuestionMetadata,
    'topicTitle' | 'prompt' | 'explanation' | 'workedSolution' | 'keywords' | 'markingRubric'
  >;
  studentText: string;
  passages?: string[];
}): Promise<Marking> {
  const { question, studentText } = params;
  const estimate = () => estimateMarking(question, studentText);
  if (isNonAnswer(studentText)) return estimate();
  const aiStatus = await getStudentAIAvailability(params.db, params.studentId);
  if (!aiStatus.enabled) return estimate();
  const outOf = maxMarksFor(question);
  // The answer cannot close its own tag and pretend to be instructions.
  const answer = studentText.slice(0, 4000).replace(/<\/?\s*student_answer[^>]*>/gi, '');
  try {
    const reply = await runHybridGuideJson<Record<string, unknown>>({
      db: params.db,
      studentId: params.studentId,
      feature: 'guide_mode',
      task: 'study-basic',
      preferredTier: 'flash',
      instructions: MARKING_INSTRUCTIONS,
      input: [
        `Topic: ${question.topicTitle}`,
        `Question (${outOf} marks): ${question.prompt}`,
        `Marking points:\n${markingPoints(question).map((p) => `- ${p}`).join('\n')}`,
        params.passages?.length ? `Course notes:\n${params.passages.join('\n\n').slice(0, 5000)}` : '',
        `<student_answer>\n${answer}\n</student_answer>`,
        `Mark it out of ${outOf}.`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      maxOutputTokens: 5000,
      timeoutMs: 60000,
    });
    return readMarking(reply?.data, { outOf, answer: studentText }) ?? estimate();
  } catch {
    return estimate();
  }
}
