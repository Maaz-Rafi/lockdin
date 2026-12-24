import { maxMarksFor } from './answer-marking.mjs';

/**
 * What the browser may see. The full questions stay in the session row on the server;
 * answers, worked solutions and hints only leave it after the student has answered or asked.
 */
const ANSWER_KEYS = [
  'correctIndex',
  'correctIndices',
  'correct',
  'expectedNumber',
  'expectedExpression',
  'expectedMatrix',
  'expectedVector',
  'expectedTable',
  'expectedGrid',
  'expectedOrder',
  'expected_answer',
  'answer',
  'tolerance',
  'keywords',
  'explanation',
  'why',
  'workedSolution',
  'markingRubric',
  'hintLadder',
  'hint',
];

/** @param {Record<string, any>} question */
export function publicQuestion(question) {
  const out = { ...(question ?? {}) };
  if (typeof out.hintCount !== 'number') out.hintCount = Array.isArray(out.hintLadder) ? out.hintLadder.length : 0;
  if (out.questionType === 'short_answer') out.marks = maxMarksFor(out);
  for (const key of ANSWER_KEYS) delete out[key];
  return out;
}

export function publicTurn(turn) {
  if (!turn || !Array.isArray(turn.cards)) return turn;
  return {
    ...turn,
    cards: turn.cards.map((card) =>
      card?.type === 'question' || card?.type === 'quick_check' ? { ...card, data: publicQuestion(card.data) } : card,
    ),
  };
}

export function publicSession(session) {
  if (!session?.state || typeof session.state !== 'object') return session;
  const state = { ...session.state };
  // Holds the question being rewritten, with its answer.
  delete state.lastWritten;
  if (state.activeCheck) {
    const { questions = [], currentIndex = 0, results: _results, ...rest } = state.activeCheck;
    void _results;
    state.activeCheck = {
      ...rest,
      currentIndex,
      total: questions.length,
      questionId: questions[currentIndex]?.questionId ?? null,
    };
  }
  if (state.lesson) {
    const { bites = [], ...rest } = state.lesson;
    state.lesson = { ...rest, total: bites.length, titles: bites.map((b) => b?.title ?? '') };
  }
  return { ...session, state };
}

/** Cleans every session and turn in an API payload. */
export function publicSessionPayload(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  const out = { ...payload };
  for (const key of ['session', 'activeSession']) if (out[key]) out[key] = publicSession(out[key]);
  for (const key of ['turn', 'lockieTurn', 'studentTurn']) if (out[key]) out[key] = publicTurn(out[key]);
  if (Array.isArray(out.turns)) out.turns = out.turns.map(publicTurn);
  return out;
}
