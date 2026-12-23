import {
  evaluateNumericAnswer,
  evaluateSymbolicEquivalence,
  gradeStructuredGridAnswer,
} from './math-parser.mjs';

export const SESSION_STAGES = [
  'exam_select',
  'scope_select',
  'confidence_check',
  'learn',
  'topic_mastery_check',
  'topic_complete',
  'chapter_test',
  'completed',
];

export const DIFFICULTY_LADDER = ['easy', 'medium', 'hard', 'exam_killer'];

export const ALLOWED_SESSION_TRANSITIONS = {
  exam_select: ['scope_select', 'confidence_check', 'learn'],
  scope_select: ['confidence_check', 'learn', 'topic_mastery_check', 'chapter_test'],
  confidence_check: ['scope_select', 'learn', 'topic_mastery_check', 'chapter_test'],
  learn: ['scope_select', 'confidence_check', 'topic_mastery_check', 'topic_complete', 'chapter_test'],
  topic_mastery_check: [
    'scope_select',
    'confidence_check',
    'learn',
    'topic_complete',
    'chapter_test',
    'completed',
  ],
  topic_complete: ['scope_select', 'learn', 'confidence_check', 'topic_mastery_check', 'chapter_test', 'completed'],
  chapter_test: ['scope_select', 'confidence_check', 'learn', 'topic_mastery_check', 'topic_complete', 'completed'],
  completed: ['exam_select', 'scope_select', 'confidence_check', 'learn'],
};

export function isValidSessionTransition(fromStage, toStage) {
  if (fromStage === toStage) return true;
  const allowed = ALLOWED_SESSION_TRANSITIONS[fromStage] ?? [];
  return allowed.includes(toStage);
}

/**
 * Safely recovers invalid or unexpected legacy session stages using persisted context.
 * Never surfaces internal stage keys to students.
 */
export function repairInvalidSessionStage(currentStage, targetStage) {
  if (SESSION_STAGES.includes(targetStage) && isValidSessionTransition(currentStage, targetStage)) {
    return targetStage;
  }
  return SESSION_STAGES.includes(currentStage) ? currentStage : 'learn';
}

export function resolveConfidencePathStage(confidencePath) {
  if (confidencePath === 'new') return 'learn';
  if (confidencePath === 'know_a_bit') return 'topic_mastery_check';
  if (confidencePath === 'got_this') return 'chapter_test';
  return 'learn';
}

/**
 * Adaptive difficulty progression anchored at 'hard' default.
 * Steps up to exam_killer on 2+ consecutive right answers; steps down smoothly on 2+ misses.
 */
export function nextAdaptiveDifficulty(currentDifficulty = 'hard', streakCorrect = 0, streakWrong = 0) {
  const safeIdx = Math.max(0, DIFFICULTY_LADDER.indexOf(currentDifficulty));
  if (streakCorrect >= 2) {
    return DIFFICULTY_LADDER[Math.min(DIFFICULTY_LADDER.length - 1, safeIdx + 1)];
  }
  if (streakWrong >= 2) {
    // Keep exam floor at 'medium' unless struggling repeatedly at 'medium'
    return DIFFICULTY_LADDER[Math.max(0, safeIdx - 1)];
  }
  return DIFFICULTY_LADDER[safeIdx] || 'hard';
}

/**
 * Strict pre-display relevance & integrity gate.
 * Prevents wrong-chapter or mismatched-subject leakage (e.g., Matrices -> Coordinate Geometry).
 * @param {{
 *   question: Record<string, any> | null | undefined;
 *   expectedSubjectId?: string | null;
 *   expectedChapterId?: string | null;
 *   allowedTopicIds?: string[];
 * }} params
 */
export function validateQuestionRelevance({
  question,
  expectedSubjectId,
  expectedChapterId,
  allowedTopicIds = [],
}) {
  if (!question) return { valid: false, reason: 'missing_question' };
  if (question.status && question.status !== 'approved') {
    return { valid: false, reason: 'unapproved_status' };
  }
  if (expectedSubjectId && question.subject_id && question.subject_id !== expectedSubjectId) {
    return { valid: false, reason: 'subject_mismatch' };
  }
  if (expectedChapterId) {
    if (question.chapter_id && question.chapter_id !== expectedChapterId) {
      return { valid: false, reason: 'chapter_mismatch' };
    }
    if (!question.chapter_id) {
      const hasTopicInChapter =
        Boolean(question.topic_id) &&
        allowedTopicIds.length > 0 &&
        allowedTopicIds.includes(question.topic_id);
      if (!hasTopicInChapter) {
        return { valid: false, reason: 'topic_outside_chapter' };
      }
    }
  }
  return { valid: true, reason: null };
}

export function gradeSessionQuestion({ question, studentAnswer }) {
  if (!question) return { correct: false, valid: false, feedback: 'Question missing.' };
  const qType = String(question.answerType || question.answer_type || question.question_type || question.questionType || 'mcq').toLowerCase();

  if (qType === 'mcq') {
    const choice = typeof studentAnswer === 'number' || /^\s*\d+\s*$/.test(String(studentAnswer)) ? Number(studentAnswer) : NaN;
    const optionCount = Array.isArray(question.options) ? question.options.length : Infinity;
    const correctIdx = Number(question.correctIndex ?? question.correct ?? 0);
    const isCorrect = Number.isInteger(choice) && choice === correctIdx;
    return {
      correct: isCorrect,
      valid: Number.isInteger(choice) && choice >= 0 && choice < optionCount,
      feedback: question.explanation || '',
    };
  }

  if (qType === 'multi_select') {
    let picked = studentAnswer;
    if (typeof studentAnswer === 'string') {
      try {
        picked = JSON.parse(studentAnswer);
      } catch {
        picked = studentAnswer.split(',').map((s) => Number(s.trim())).filter(Number.isInteger);
      }
    }
    const expected = Array.isArray(question.correctIndices) ? question.correctIndices.map(Number).sort() : [];
    const actual = Array.isArray(picked) ? [...new Set(picked.map(Number).filter(Number.isInteger))].sort() : [];
    const isCorrect = expected.length > 0 && expected.length === actual.length && expected.every((v, i) => v === actual[i]);
    return {
      correct: isCorrect,
      valid: actual.length > 0,
      feedback: question.explanation || '',
    };
  }

  if (qType === 'numeric') {
    const res = evaluateNumericAnswer(
      String(studentAnswer ?? ''),
      question.expectedNumber ?? question.expected_answer ?? question.answer ?? '',
      Number(question.tolerance ?? 0.02),
    );
    return {
      correct: res.correct,
      valid: res.valid,
      feedback: res.valid
        ? question.explanation || ''
        : 'Enter a valid number, fraction, or percentage (for example, 12.5, 3/4, or 15%).',
    };
  }

  if (qType === 'symbolic_expression' || qType === 'quadratic_equation' || qType === 'equation') {
    const expectedExpr = String(
      question.expectedExpression ?? question.expected_answer ?? question.expectedNumber ?? '',
    );
    const vars = Array.isArray(question.variables) ? question.variables : ['x', 'y'];
    const sym = evaluateSymbolicEquivalence(String(studentAnswer ?? ''), expectedExpr, vars);
    if (!sym.valid) {
      return {
        correct: false,
        valid: false,
        feedback: 'Enter a valid mathematical expression or equation (for example, x^2 - 5x + 6 = 0).',
      };
    }
    return {
      correct: sym.correct,
      valid: true,
      feedback: question.explanation || '',
    };
  }

  if (qType === 'matrix_grid' || qType === 'matrix') {
    const expectedGrid = question.expectedMatrix ?? question.expectedGrid ?? [];
    const res = gradeStructuredGridAnswer(studentAnswer, expectedGrid, Number(question.tolerance ?? 0.02));
    return {
      correct: res.correct,
      valid: res.valid,
      feedback: res.valid ? question.explanation || '' : 'Complete every cell of the matrix with numeric values.',
    };
  }

  if (qType === 'vector_tuple' || qType === 'vector' || qType === 'math_table' || qType === 'table') {
    const expectedGrid = question.expectedVector
      ? [question.expectedVector]
      : question.expectedTable ?? question.expectedGrid ?? [];
    const formattedStudent =
      Array.isArray(studentAnswer) && !Array.isArray(studentAnswer[0]) && question.expectedVector
        ? [studentAnswer]
        : studentAnswer;
    const res = gradeStructuredGridAnswer(formattedStudent, expectedGrid, Number(question.tolerance ?? 0.02));
    return {
      correct: res.correct,
      valid: res.valid,
      feedback: res.valid ? question.explanation || '' : 'Fill in every structured entry with valid numbers.',
    };
  }

  if (qType === 'step_math' || qType === 'step_by_step') {
    let finalValue = String(studentAnswer ?? '');
    if (studentAnswer && typeof studentAnswer === 'object') {
      finalValue = String(studentAnswer.finalAnswer ?? studentAnswer.final ?? '');
    } else if (typeof studentAnswer === 'string' && studentAnswer.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(studentAnswer);
        finalValue = String(parsed.finalAnswer ?? parsed.final ?? '');
      } catch {
        // use raw text
      }
    }
    const res = evaluateNumericAnswer(
      finalValue,
      question.expectedNumber ?? question.expected_answer ?? question.answer ?? '',
      Number(question.tolerance ?? 0.02),
    );
    return {
      correct: res.correct,
      valid: res.valid,
      feedback: res.valid
        ? question.explanation || ''
        : 'Include your working steps and a valid numeric final answer.',
    };
  }

  if (qType === 'matching_ordering') {
    let submittedOrder = studentAnswer;
    if (typeof studentAnswer === 'string') {
      try {
        submittedOrder = JSON.parse(studentAnswer);
      } catch {
        submittedOrder = studentAnswer.split(',').map((s) => s.trim());
      }
    }
    const expectedOrder = Array.isArray(question.expectedOrder) ? question.expectedOrder : [];
    const valid = Array.isArray(submittedOrder) && submittedOrder.length === expectedOrder.length;
    const isCorrect =
      valid && expectedOrder.every((val, idx) => String(submittedOrder[idx]) === String(val));
    return {
      correct: isCorrect,
      valid,
      feedback: question.explanation || '',
    };
  }

  // Short written answers: keyword check + flag for source-grounded LLM rubric when open-ended
  let textVal = String(studentAnswer ?? '').trim();
  if (textVal.startsWith('{')) {
    try {
      const parsed = JSON.parse(textVal);
      if (parsed && typeof parsed.text === 'string') textVal = parsed.text.trim();
    } catch {
      // plain string
    }
  }
  const lower = textVal.toLowerCase();
  const keywords = Array.isArray(question.keywords) ? question.keywords : [];
  const matched = keywords.filter((kw) => lower.includes(String(kw).toLowerCase())).length;
  const threshold = Math.max(1, Math.ceil(keywords.length * 0.5));
  return {
    correct: keywords.length ? matched >= threshold : lower.length >= 20,
    valid: textVal.length >= 2,
    feedback: question.explanation || '',
    requiresRubric: true,
    studentText: textVal,
  };
}

export function evaluateSessionMasteryOutcome({
  correctCount,
  totalCount,
  thresholdPercent = 50,
}) {
  const safeTotal = Math.max(1, Number(totalCount) || 1);
  const scorePct = Math.round(((Number(correctCount) || 0) * 100) / safeTotal);
  const locked = scorePct >= Number(thresholdPercent || 50);
  return {
    scorePct,
    locked,
    lockieState: locked ? 'celebrating' : 'concerned',
  };
}

export const DEFAULT_CONCEPT_QUIZ_COUNT = 5;

export const ALLOWED_TUTOR_FOLLOWUP_MODES = ['slower', 'example', 'lost'];

/**
 * Strips raw PDF/RAG chunk headers, OCR page markers, and bracketed page tags
 * so internal retrieval artifacts never leak into student-facing prose.
 */
export function sanitizeSourcePassage(raw) {
  let text = String(raw || '');
  text = text.replace(/\[[^\]]*(?:\bpage\b|\bslide\b|\.pdf|\.pptx?)[^\]]*\]\s*/gi, '');
  text = text.replace(/^---\s*(?:page|slide)\s*\d+[^\n]*---\s*$/gim, '');
  text = text.replace(/^(?:ocr\s*)?(?:page|slide)\s+\d+(?:\s+of\s+\d+)?\s*:?\s*$/gim, '');
  text = text.replace(/^\s*(?:source|file)\s*:\s*[^\n]+\.(?:pdf|pptx?)\s*$/gim, '');
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

export function isBoilerplatePrefacePassage(raw) {
  const cleaned = sanitizeSourcePassage(raw).toLowerCase();
  if (!cleaned || cleaned.length < 40) return true;
  const prefaceSignals = [
    'table of contents',
    'course outline',
    'module overview',
    'session plan',
    'syllabus overview',
    'reference textbook',
    'prescribed book',
    'learning outcomes:',
    'course objectives:',
    'bachelor of business administration',
  ];
  const matches = prefaceSignals.filter((sig) => cleaned.includes(sig)).length;
  return matches >= 2 || (cleaned.length < 180 && matches >= 1);
}

/**
 * Computes syllabus coverage and remaining chapters/concepts filtered cleanly
 * by exam_type / syllabus_items so "What's left?" never invents scope.
 * @param {{ items?: Array<{ title: string; unitId?: string | null; completed?: boolean; mastered?: boolean; examTypes?: string[] }>; examType?: string | null; selectedChapterIds?: string[] }} [params]
 */
export function verifySyllabusCoverage({ items = [], examType = null, selectedChapterIds = [] } = {}) {
  const normalizedExam = examType ? String(examType).trim().toLowerCase() : null;
  const selectedSet = new Set((selectedChapterIds || []).map(String));

  const scoped = (items || []).filter((item) => {
    if (selectedSet.size > 0 && item.unitId && !selectedSet.has(String(item.unitId))) {
      return false;
    }
    if (normalizedExam && Array.isArray(item.examTypes) && item.examTypes.length > 0) {
      return item.examTypes.some((t) => String(t).trim().toLowerCase() === normalizedExam);
    }
    return true;
  });

  const targetList = scoped.length > 0 ? scoped : (items || []);
  const completed = targetList.filter((i) => Boolean(i.completed) || Boolean(i.mastered));
  const remaining = targetList.filter((i) => !i.completed && !i.mastered);

  return {
    total: targetList.length,
    completedCount: completed.length,
    remainingCount: remaining.length,
    completionPct: targetList.length > 0 ? Math.round((completed.length * 100) / targetList.length) : 0,
    remainingTitles: remaining.map((i) => i.title),
    completedTitles: completed.map((i) => i.title),
  };
}

/**
 * Deterministic prompt fingerprint for cross-assessment deduplication.
 * @param {string} prompt
 */
export function buildQuestionFingerprint(prompt) {
  const normalized = String(prompt || '')
    .toLowerCase()
    .replace(/\$\$?|\\begin\{[^}]+\}|\\end\{[^}]+\}/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return normalized.slice(0, 160);
}

/**
 * Flags trivial warm-up or Easy-tagged items so assessments default cleanly to Medium/Hard.
 * @param {Record<string, any>} row
 */
export function isTrivialEasyQuestion(row) {
  if (!row) return false;
  const diff = String(row.difficulty || '').toLowerCase();
  if (diff === 'easy') return true;
  const srcObj = row.source && typeof row.source === 'object' ? row.source : {};
  const label = `${srcObj.label || ''} ${srcObj.title || ''} ${row.sourceLabel || ''}`.toLowerCase();
  return /\bwarm[- ]?up\b|_easy\b|\beasy\.pdf\b/.test(label);
}

/**
 * Selects unseen questions prioritizing Medium/Hard mix and excluding seen fingerprints.
 * @param {{
 *   rows?: Array<Record<string, any>>;
 *   limit?: number;
 *   targetDifficulty?: string;
 *   seenFingerprints?: Set<string> | string[];
 *   mediumRatio?: number;
 * }} [params]
 */
export function selectBalancedQuestionRows({
  rows = [],
  limit = 5,
  targetDifficulty = 'hard',
  seenFingerprints = new Set(),
  mediumRatio = 0.6,
} = {}) {
  const seen = seenFingerprints instanceof Set ? seenFingerprints : new Set(seenFingerprints || []);
  const allowEasy = String(targetDifficulty).toLowerCase() === 'easy';
  const batchSeen = new Set();

  const unseenNonTrivial = [];
  for (const row of rows) {
    const fp = buildQuestionFingerprint(row.question || row.prompt || '');
    if (!fp || seen.has(fp) || batchSeen.has(fp)) continue;
    if (!allowEasy && isTrivialEasyQuestion(row)) continue;
    batchSeen.add(fp);
    unseenNonTrivial.push(row);
  }

  if (unseenNonTrivial.length === 0) return [];

  const mediums = unseenNonTrivial.filter((r) => String(r.difficulty || '').toLowerCase() === 'medium');
  const hards = unseenNonTrivial.filter((r) => {
    const d = String(r.difficulty || '').toLowerCase();
    return d === 'hard' || d === 'exam_killer';
  });

  const desiredMedium =
    targetDifficulty === 'exam_killer'
      ? Math.max(0, Math.floor(limit * 0.25))
      : targetDifficulty === 'medium'
        ? Math.ceil(limit * 0.7)
        : Math.round(limit * Number(mediumRatio || 0.6));

  const picked = [];
  const pickedIds = new Set();

  for (const r of mediums.slice(0, desiredMedium)) {
    const id = String(r.id || r.questionId || buildQuestionFingerprint(r.question || r.prompt));
    if (!pickedIds.has(id)) {
      picked.push(r);
      pickedIds.add(id);
    }
  }
  for (const r of hards) {
    if (picked.length >= limit) break;
    const id = String(r.id || r.questionId || buildQuestionFingerprint(r.question || r.prompt));
    if (!pickedIds.has(id)) {
      picked.push(r);
      pickedIds.add(id);
    }
  }
  for (const r of unseenNonTrivial) {
    if (picked.length >= limit) break;
    const id = String(r.id || r.questionId || buildQuestionFingerprint(r.question || r.prompt));
    if (!pickedIds.has(id)) {
      picked.push(r);
      pickedIds.add(id);
    }
  }

  return picked.slice(0, limit);
}

/**
 * Makes sure a quiz asks at least one question on every topic it covers.
 * A missing topic gets the question from makeQuestion. When the quiz is full, it takes the place of
 * the last question on a topic that has more than one.
 * @template {{ topicId?: string | null }} Q
 * @template {{ id: string }} T
 * @param {{ questions: Q[]; topics: T[]; limit: number; makeQuestion: (topic: T) => Q }} params
 * @returns {Q[]}
 */
export function coverEveryTopic({ questions, topics, limit, makeQuestion }) {
  const result = [...questions];
  const countFor = (id) => result.filter((q) => String(q.topicId) === id).length;
  const ids = new Set(topics.map((t) => t.id));
  for (const topic of topics) {
    if (countFor(topic.id) > 0) continue;
    if (result.length >= limit) {
      const spare = result.findLastIndex((q) => !ids.has(String(q.topicId)) || countFor(String(q.topicId)) > 1);
      if (spare < 0) break;
      result.splice(spare, 1);
    }
    result.push(makeQuestion(topic));
  }
  return result;
}

/**
 * Produces distinct, problem-specific stepped hints without generic boilerplate fallbacks.
 * @param {{ prompt?: string; workedSolution?: string[]; explanation?: string; topicTitle?: string; existingHints?: string[] }} [params]
 */
export function buildQuestionSpecificHints({
  prompt = '',
  workedSolution = [],
  explanation = '',
  topicTitle = 'this topic',
  existingHints = [],
} = {}) {
  const cleanExisting = (existingHints || [])
    .map((h) => String(h || '').trim())
    .filter((h) => h.length > 8 && !/^Focus on the core rule for/i.test(h) && !/^Check the cited slide/i.test(h));
  if (cleanExisting.length >= 2) return cleanExisting;

  const steps = (workedSolution || []).map((s) => String(s || '').trim()).filter((s) => s.length > 10);
  const hints = [...cleanExisting];

  if (steps.length > 0 && hints.length === 0) {
    const firstCue = steps[0].replace(/^Step\s*\d+\s*[:.)-]?\s*/i, '').slice(0, 140);
    hints.push(`Start with setup: ${firstCue}${steps[0].length > 140 ? '…' : ''}`);
  }
  if (steps.length > 1 && hints.length < 2) {
    const secondCue = steps[1].replace(/^Step\s*\d+\s*[:.)-]?\s*/i, '').slice(0, 140);
    hints.push(`Next move: ${secondCue}${steps[1].length > 140 ? '…' : ''}`);
  }

  const trimmedPrompt = String(prompt || '').replace(/\s+/g, ' ').trim();
  if (hints.length === 0 && trimmedPrompt) {
    const numbersOrSymbols = trimmedPrompt.match(/[A-Za-z]\s*=|bmatrix|det|probability|elasticity|marginal|derivative|integral|matrix/i);
    const cue = numbersOrSymbols
      ? `Identify the given ${numbersOrSymbols[0].trim()} relationship in the prompt and write the standard ${topicTitle} equation before substituting.`
      : `Extract every given constraint from the prompt ("${trimmedPrompt.slice(0, 65)}…") and match it to the governing ${topicTitle} condition.`;
    hints.push(cue);
  }
  if (hints.length < 2 && explanation && explanation.trim().length > 15) {
    hints.push(`Double-check your intermediate value using: ${explanation.trim().slice(0, 130)}${explanation.length > 130 ? '…' : ''}`);
  }

  return hints.length > 0
    ? hints
    : [`Break "${trimmedPrompt.slice(0, 60) || topicTitle}" into known inputs first, then apply the governing relation.`];
}
