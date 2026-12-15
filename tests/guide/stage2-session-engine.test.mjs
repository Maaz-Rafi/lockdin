import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { evaluateSafeMathExpression, evaluateNumericAnswer } from '../../src/lib/guide/math-parser.mjs';
import {
  evaluateSessionMasteryOutcome,
  gradeSessionQuestion,
  isValidSessionTransition,
  resolveConfidencePathStage,
} from '../../src/lib/guide/session-machine.mjs';

const ROOT = process.cwd();

test('math-parser evaluates safe numeric and math functions with no eval/Function', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'src/lib/guide/math-parser.mjs'), 'utf8');
  const codeOnly = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/\beval\s*\(/.test(codeOnly), false, 'Must never use eval()');
  assert.equal(/\bFunction\s*\(/.test(codeOnly), false, 'Must never use new Function()');

  assert.equal(evaluateSafeMathExpression('2 + 3 * 4'), 14);
  assert.equal(evaluateSafeMathExpression('(2 + 3)^2'), 25);
  assert.equal(evaluateSafeMathExpression('3 / 4'), 0.75);
  assert.equal(evaluateSafeMathExpression('15%'), 0.15);
  assert.equal(evaluateSafeMathExpression('sqrt(16) + 1'), 5);
  assert.equal(evaluateSafeMathExpression('import process'), null);

  assert.equal(evaluateNumericAnswer('3/4', '0.75').correct, true);
  assert.equal(evaluateNumericAnswer('24.99', '25', 0.02).correct, true);
  assert.equal(evaluateNumericAnswer('100', '25', 0.02).correct, false);
  assert.equal(evaluateNumericAnswer('abc', '25').valid, false);
});

test('session-machine validates allowed transitions and confidence branching', () => {
  assert.equal(isValidSessionTransition('exam_select', 'scope_select'), true);
  assert.equal(isValidSessionTransition('exam_select', 'completed'), false);
  assert.equal(isValidSessionTransition('confidence_check', 'learn'), true);
  assert.equal(isValidSessionTransition('confidence_check', 'chapter_test'), true);
  assert.equal(isValidSessionTransition('learn', 'topic_mastery_check'), true);

  assert.equal(resolveConfidencePathStage('new'), 'learn');
  assert.equal(resolveConfidencePathStage('know_a_bit'), 'topic_mastery_check');
  assert.equal(resolveConfidencePathStage('got_this'), 'chapter_test');
});

test('gradeSessionQuestion and mastery threshold gate topic locking accurately', () => {
  const mcq = gradeSessionQuestion({
    question: { question_type: 'mcq', correctIndex: 2, explanation: 'Right!' },
    studentAnswer: 2,
  });
  assert.equal(mcq.correct, true);

  const stepMath = gradeSessionQuestion({
    question: { question_type: 'step_math', expectedNumber: '0.25', tolerance: 0.01 },
    studentAnswer: '1/4',
  });
  assert.equal(stepMath.correct, true);

  const pass = evaluateSessionMasteryOutcome({ correctCount: 4, totalCount: 5, thresholdPercent: 80 });
  assert.equal(pass.locked, true);
  assert.equal(pass.scorePct, 80);
  assert.equal(pass.lockieState, 'celebrating');

  const fail = evaluateSessionMasteryOutcome({ correctCount: 3, totalCount: 5, thresholdPercent: 80 });
  assert.equal(fail.locked, false);
  assert.equal(fail.lockieState, 'concerned');
});

test('Stage 2 migration enforces 90-day retention, owner-only RLS, and idempotency', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261219000002_stage2_lockie_sessions.sql'),
    'utf8',
  );
  assert.match(sql, /interval '90 days'/);
  assert.match(sql, /UNIQUE \(user_id, request_id\)/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /'guide_session'/);

  const engine = fs.readFileSync(path.join(ROOT, 'src/lib/guide/session-engine.ts'), 'utf8');
  assert.match(engine, /student_xp_awards/);
  assert.match(engine, /23505/);
});
