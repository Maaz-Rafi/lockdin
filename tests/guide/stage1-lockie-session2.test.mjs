import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  evaluateSymbolicEquivalence,
  gradeStructuredGridAnswer,
} from '../../src/lib/guide/math-parser.mjs';
import {
  gradeSessionQuestion,
  isValidSessionTransition,
  nextAdaptiveDifficulty,
  repairInvalidSessionStage,
  validateQuestionRelevance,
} from '../../src/lib/guide/session-machine.mjs';

const ROOT = process.cwd();

test('Stage 1 regression: Matrices session explicitly rejects Coordinate Geometry or mismatched-chapter question', () => {
  const matricesQuestion = {
    id: 'q-matrices-1',
    subject_id: 'bm-101',
    chapter_id: 'ch-matrices',
    topic_id: 't-det',
    status: 'approved',
  };
  const coordGeomQuestion = {
    id: 'q-coord-1',
    subject_id: 'bm-101',
    chapter_id: 'ch-coord-geom',
    topic_id: 't-slope',
    status: 'approved',
  };

  assert.equal(
    validateQuestionRelevance({
      question: matricesQuestion,
      expectedSubjectId: 'bm-101',
      expectedChapterId: 'ch-matrices',
    }).valid,
    true,
  );

  const rejected = validateQuestionRelevance({
    question: coordGeomQuestion,
    expectedSubjectId: 'bm-101',
    expectedChapterId: 'ch-matrices',
  });
  assert.equal(rejected.valid, false);
  assert.equal(rejected.reason, 'chapter_mismatch');

  // Verify academic-questions never drops chapter constraint on battle_bank fallback
  const aqSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/academic-questions.ts'), 'utf8');
  assert.match(aqSrc, /\.eq\('chapter_id', unitId\)/);
  assert.match(aqSrc, /question:rejected_mismatch/);
});

test('Stage 1 structured math parser & generic grader evaluate matrices, quadratics, tables, vectors, and step math without eval()', () => {
  const parserSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/math-parser.mjs'), 'utf8');
  const codeOnly = parserSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/\beval\s*\(/.test(codeOnly), false);
  assert.equal(/\bFunction\s*\(/.test(codeOnly), false);

  assert.equal(
    evaluateSymbolicEquivalence('x^2 - 5x + 6 = 0', '(x - 2)(x - 3) = 0', ['x']).correct,
    true,
  );
  assert.equal(
    evaluateSymbolicEquivalence('x^2 + 5x + 6 = 0', '(x - 2)(x - 3) = 0', ['x']).correct,
    false,
  );

  assert.equal(
    gradeStructuredGridAnswer(
      [
        ['1', '2'],
        ['3', '4'],
      ],
      [
        [1, 2],
        [3, 4],
      ],
    ).correct,
    true,
  );

  assert.equal(
    gradeSessionQuestion({
      question: {
        questionType: 'multi_select',
        correctIndices: [0, 2],
      },
      studentAnswer: [2, 0],
    }).correct,
    true,
  );

  assert.equal(
    gradeSessionQuestion({
      question: {
        answerType: 'vector_tuple',
        expectedVector: [3, -1, 4],
      },
      studentAnswer: ['3', '-1', '4'],
    }).correct,
    true,
  );

  assert.equal(
    gradeSessionQuestion({
      question: {
        answerType: 'step_math',
        expectedNumber: '15.5',
      },
      studentAnswer: { steps: ['BEP = FC / (P - VC)'], finalAnswer: '31/2' },
    }).correct,
    true,
  );

  assert.equal(
    gradeSessionQuestion({
      question: {
        questionType: 'short_answer',
        keywords: ['determinant', 'singular'],
      },
      studentAnswer: 'When the determinant is zero, the matrix is singular and has no inverse.',
    }).correct,
    true,
  );
});

test('Stage 1 state machine supports chapter_test -> next topic/chapter & difficulty ladder defaults to Hard', () => {
  assert.equal(isValidSessionTransition('chapter_test', 'topic_mastery_check'), true);
  assert.equal(isValidSessionTransition('chapter_test', 'confidence_check'), true);
  assert.equal(isValidSessionTransition('chapter_test', 'scope_select'), true);
  assert.equal(isValidSessionTransition('learn', 'confidence_check'), true);
  assert.equal(repairInvalidSessionStage('chapter_test', 'topic_mastery_check'), 'topic_mastery_check');

  assert.equal(nextAdaptiveDifficulty('hard', 2, 0), 'exam_killer');
  assert.equal(nextAdaptiveDifficulty('hard', 0, 2), 'medium');
  assert.equal(nextAdaptiveDifficulty('hard', 1, 0), 'hard');

  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261220000001_lockie_session_2_core.sql'),
    'utf8',
  );
  assert.match(sql, /DEFAULT 'hard'/);
  assert.match(sql, /worked_solution jsonb/);
  assert.match(sql, /answer_schema jsonb/);
});
