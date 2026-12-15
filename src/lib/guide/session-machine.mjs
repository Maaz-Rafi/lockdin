import { evaluateNumericAnswer } from './math-parser.mjs';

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

export const ALLOWED_SESSION_TRANSITIONS = {
  exam_select: ['scope_select'],
  scope_select: ['confidence_check', 'learn'],
  confidence_check: ['learn', 'topic_mastery_check', 'chapter_test'],
  learn: ['topic_mastery_check', 'topic_complete'],
  topic_mastery_check: ['learn', 'topic_complete', 'chapter_test'],
  topic_complete: ['learn', 'confidence_check', 'chapter_test', 'completed'],
  chapter_test: ['learn', 'topic_complete', 'completed'],
  completed: ['exam_select', 'scope_select'],
};

export function isValidSessionTransition(fromStage, toStage) {
  if (fromStage === toStage) return true;
  const allowed = ALLOWED_SESSION_TRANSITIONS[fromStage] ?? [];
  return allowed.includes(toStage);
}

export function resolveConfidencePathStage(confidencePath) {
  if (confidencePath === 'new') return 'learn';
  if (confidencePath === 'know_a_bit') return 'topic_mastery_check';
  if (confidencePath === 'got_this') return 'chapter_test';
  return 'learn';
}

export function gradeSessionQuestion({ question, studentAnswer }) {
  if (!question) return { correct: false, feedback: 'Question missing.' };
  const qType = question.question_type || 'mcq';

  if (qType === 'mcq') {
    const choice = Number(studentAnswer);
    const correctIdx = Number(question.correctIndex ?? question.correct ?? 0);
    const isCorrect = Number.isInteger(choice) && choice === correctIdx;
    return {
      correct: isCorrect,
      feedback: question.explanation || '',
    };
  }

  if (qType === 'numeric' || qType === 'step_math') {
    const res = evaluateNumericAnswer(
      String(studentAnswer ?? ''),
      question.expectedNumber ?? question.answer ?? '',
      Number(question.tolerance ?? 0.02),
    );
    return {
      correct: res.correct,
      valid: res.valid,
      feedback: res.valid
        ? question.explanation || ''
        : 'Enter a valid number or math expression (for example, 12.5 or 3/4).',
    };
  }

  // Spot-the-mistake or short answer deterministic keyword fallback when AI rubric not required
  const text = String(studentAnswer ?? '').trim().toLowerCase();
  const keywords = Array.isArray(question.keywords) ? question.keywords : [];
  const matched = keywords.filter((kw) => text.includes(String(kw).toLowerCase())).length;
  const threshold = Math.max(1, Math.ceil(keywords.length * 0.5));
  return {
    correct: keywords.length ? matched >= threshold : text.length >= 20,
    feedback: question.explanation || '',
    requiresRubric: keywords.length === 0,
  };
}

export function evaluateSessionMasteryOutcome({
  correctCount,
  totalCount,
  thresholdPercent = 80,
}) {
  const safeTotal = Math.max(1, Number(totalCount) || 1);
  const scorePct = Math.round(((Number(correctCount) || 0) * 100) / safeTotal);
  const locked = scorePct >= Number(thresholdPercent || 80);
  return {
    scorePct,
    locked,
    lockieState: locked ? 'celebrating' : 'concerned',
  };
}
