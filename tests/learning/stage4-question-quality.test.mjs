import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildQuestionFingerprint,
  buildQuestionSpecificHints,
  isTrivialEasyQuestion,
  selectBalancedQuestionRows,
  validateQuestionRelevance,
} from '../../src/lib/guide/session-machine.mjs';

const ROOT = process.cwd();

test('Stage 4: validateQuestionRelevance rejects cross-chapter questions (Matrices vs Coordinate Geometry)', () => {
  const coordGeoRow = {
    id: 'q-geo-1',
    subject_id: 'subj-bm',
    chapter_id: 'chap-coord-geo',
    topic_id: 'topic-slope',
    status: 'approved',
  };
  const missingChapterRow = {
    id: 'q-orphan',
    subject_id: 'subj-bm',
    chapter_id: null,
    topic_id: 'topic-outside',
    status: 'approved',
  };
  const matricesRow = {
    id: 'q-mat-1',
    subject_id: 'subj-bm',
    chapter_id: 'chap-matrices',
    topic_id: 'topic-det',
    status: 'approved',
  };

  assert.deepEqual(
    validateQuestionRelevance({
      question: coordGeoRow,
      expectedSubjectId: 'subj-bm',
      expectedChapterId: 'chap-matrices',
      allowedTopicIds: ['topic-det'],
    }),
    { valid: false, reason: 'chapter_mismatch' },
  );

  assert.deepEqual(
    validateQuestionRelevance({
      question: missingChapterRow,
      expectedSubjectId: 'subj-bm',
      expectedChapterId: 'chap-matrices',
      allowedTopicIds: ['topic-det'],
    }),
    { valid: false, reason: 'topic_outside_chapter' },
  );

  assert.deepEqual(
    validateQuestionRelevance({
      question: matricesRow,
      expectedSubjectId: 'subj-bm',
      expectedChapterId: 'chap-matrices',
      allowedTopicIds: ['topic-det'],
    }),
    { valid: true, reason: null },
  );
});

test('Stage 4: selectBalancedQuestionRows enforces zero repetition and rejects Easy/Warm-up by default', () => {
  const repeatedStem = 'Solve x + y = 6 and x - y = -4. What is x?';
  const rows = [
    {
      id: 'warm-1',
      difficulty: 'easy',
      question: 'What is a 2x2 identity matrix?',
      source: { label: '07_Ch3_Matrices_and_Determinants_Easy.pdf (Warm-up)' },
    },
    { id: 'seen-1', difficulty: 'medium', question: repeatedStem, source: { label: 'Ch3 Notes' } },
    { id: 'm1', difficulty: 'medium', question: 'Compute det(A) when A=[[3,k],[2,4]] and det(A)=6.', source: { label: 'Ch3' } },
    { id: 'm2', difficulty: 'medium', question: 'Solve AB - BA for two non-commuting 2x2 matrices.', source: { label: 'Ch3' } },
    { id: 'm3', difficulty: 'medium', question: 'Find inverse of matrix M=[[2,1],[5,3]] for production mix.', source: { label: 'Ch3' } },
    { id: 'h1', difficulty: 'hard', question: 'Given rank(A)=2 for a 3x3 cofactor system, solve for parameter p.', source: { label: 'Ch3' } },
    { id: 'h2', difficulty: 'exam_killer', question: 'Optimize two-plant allocation using Cramer rule under constraint k.', source: { label: 'Ch3' } },
  ];

  assert.equal(isTrivialEasyQuestion(rows[0]), true);

  const seen = new Set([buildQuestionFingerprint(repeatedStem)]);
  const picked = selectBalancedQuestionRows({
    rows,
    limit: 5,
    targetDifficulty: 'hard',
    seenFingerprints: seen,
  });

  assert.equal(picked.length, 5);
  assert.ok(!picked.some((q) => q.id === 'warm-1'), 'Warm-up Easy row excluded');
  assert.ok(!picked.some((q) => q.id === 'seen-1'), 'Seen ledger stem excluded');

  const medCount = picked.filter((q) => q.difficulty === 'medium').length;
  const hardCount = picked.filter((q) => q.difficulty === 'hard' || q.difficulty === 'exam_killer').length;
  assert.equal(medCount, 3);
  assert.equal(hardCount, 2);
});

test('Stage 4: buildQuestionSpecificHints replaces boilerplate with distinct problem-derived hints', () => {
  const hints = buildQuestionSpecificHints({
    prompt: 'Find eigenvalues of profit transition matrix P = [[0.8, 0.2], [0.3, 0.7]].',
    workedSolution: [
      'Step 1: Form characteristic equation det(P - λI) = (0.8 - λ)(0.7 - λ) - 0.06 = 0.',
      'Step 2: Expand quadratic λ^2 - 1.5λ + 0.50 = 0 and solve for roots λ = 1, 0.5.',
    ],
    explanation: 'Characteristic roots of stochastic matrices always include 1.',
    topicTitle: 'Matrices and Determinants',
    existingHints: ['Focus on the core rule for Matrices and Determinants.', 'Check the cited slide carefully.'],
  });

  assert.equal(hints.length, 2);
  assert.notEqual(hints[0], hints[1]);
  assert.ok(!/Focus on the core rule/i.test(hints[0]));
  assert.ok(/characteristic equation/i.test(hints[0]));
  assert.ok(/quadratic/i.test(hints[1]));
});

test('Stage 4: topic graph, mistake items, and question ledger wiring are present', () => {
  const graphSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/topic-graph.ts'), 'utf8');
  const aqSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/academic-questions.ts'), 'utf8');
  const engineSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/session-engine.ts'), 'utf8');
  const examSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/exam-finishing.ts'), 'utf8');

  assert.match(graphSrc, /res\.unit_id !== topic\.unit_id/);
  assert.match(graphSrc, /q\.chapter_id !== topic\.unit_id/);
  assert.match(aqSrc, /student_question_ledger/);
  assert.match(engineSrc, /source_ref:\s*`guide:\$\{sessionId\}:\$\{currentQ\.questionId\}`/);
  assert.match(examSrc, /source_ref:\s*`sample:\$\{attemptId\}:\$\{q\.id\}`/);
  assert.doesNotMatch(examSrc, /\.eq\('status',\s*'active'\)/);
});
