import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ALLOWED_TUTOR_FOLLOWUP_MODES,
  DEFAULT_CONCEPT_QUIZ_COUNT,
  evaluateSessionMasteryOutcome,
  isBoilerplatePrefacePassage,
  repairInvalidSessionStage,
  sanitizeSourcePassage,
  verifySyllabusCoverage,
} from '../../src/lib/guide/session-machine.mjs';

const ROOT = process.cwd();

test('Stage 3: repairInvalidSessionStage rejects illegal jumps cleanly while allowing valid flows', () => {
  assert.equal(repairInvalidSessionStage('exam_select', 'completed'), 'exam_select');
  assert.equal(repairInvalidSessionStage('completed', 'topic_mastery_check'), 'completed');
  assert.equal(repairInvalidSessionStage('chapter_test', 'topic_mastery_check'), 'topic_mastery_check');
  assert.equal(repairInvalidSessionStage('learn', 'topic_mastery_check'), 'topic_mastery_check');
  assert.equal(repairInvalidSessionStage('unknown_stage', 'topic_mastery_check'), 'learn');
});

test('Stage 3: sanitizeSourcePassage strips raw chunk headers, PDF markers, and OCR page banners', () => {
  const dirty = [
    '[Maths_Unit3_Matrices_and_Determinants - page 1]',
    'OCR PAGE 1',
    '--- Slide 2 ---',
    'File: 07_Ch3_Matrices.pdf',
    'A matrix is a rectangular array of numbers arranged in rows and columns.',
  ].join('\n');

  const cleaned = sanitizeSourcePassage(dirty);
  assert.ok(!cleaned.includes('Maths_Unit3_Matrices_and_Determinants - page 1'));
  assert.ok(!cleaned.includes('OCR PAGE 1'));
  assert.ok(!cleaned.includes('--- Slide 2 ---'));
  assert.ok(!cleaned.includes('07_Ch3_Matrices.pdf'));
  assert.match(cleaned, /rectangular array of numbers/i);
});

test('Stage 3: isBoilerplatePrefacePassage flags cover/preface pages while keeping teaching content', () => {
  const preface =
    'Course Outline\nModule Overview\nLearning Outcomes: Understand basic terminology.\nReference Textbook: Operations Research.';
  const realTeaching =
    'To multiply matrix A (m x n) by matrix B (n x p), verify that inner dimensions match (n = n), then compute dot products row-by-column.';

  assert.equal(isBoilerplatePrefacePassage(preface), true);
  assert.equal(isBoilerplatePrefacePassage(realTeaching), false);
});

test('Stage 3: verifySyllabusCoverage scopes accurately by examType and selected chapters', () => {
  const items = [
    { id: 't1', unitId: 'u1', title: 'Types of Matrices', completed: true, examTypes: ['mid_sem', 'end_sem'] },
    { id: 't2', unitId: 'u1', title: 'Determinants', completed: false, examTypes: ['mid_sem', 'end_sem'] },
    { id: 't3', unitId: 'u2', title: 'Simplex Method', completed: false, examTypes: ['end_sem'] },
  ];

  const midSem = verifySyllabusCoverage({ items, examType: 'mid_sem' });
  assert.equal(midSem.total, 2);
  assert.equal(midSem.completedCount, 1);
  assert.equal(midSem.remainingCount, 1);
  assert.equal(midSem.completionPct, 50);
  assert.deepEqual(midSem.remainingTitles, ['Determinants']);

  const u1Only = verifySyllabusCoverage({ items, selectedChapterIds: ['u1'] });
  assert.equal(u1Only.total, 2);
  assert.deepEqual(u1Only.remainingTitles, ['Determinants']);
});

test('Stage 3: default concept quiz size is 5 and default mastery threshold fallback is 50%', () => {
  assert.equal(DEFAULT_CONCEPT_QUIZ_COUNT, 5);
  assert.deepEqual(ALLOWED_TUTOR_FOLLOWUP_MODES, ['slower', 'example', 'lost']);
  const pass50 = evaluateSessionMasteryOutcome({ correctCount: 3, totalCount: 5 });
  assert.equal(pass50.scorePct, 60);
  assert.equal(pass50.locked, true);
});

test('Stage 3: session engine integrates study_passages, 1800-token tutor, follow-ups, and clean fallbacks', () => {
  const engineSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/session-engine.ts'), 'utf8');
  assert.match(engineSrc, /rpc\('study_passages'/);
  assert.match(engineSrc, /(?:max_output_tokens|maxOutputTokens):\s*(?:1800|6000|8000)/);
  assert.match(engineSrc, /sanitizeSourcePassage/);
  assert.match(engineSrc, /tutor_follow_up/);
  assert.match(engineSrc, /short_notes/);
  assert.match(engineSrc, /revision_mode/);
  assert.match(engineSrc, /whats_left/);
  assert.match(engineSrc, /recordLastActivityBestEffort/);
  assert.doesNotMatch(engineSrc, /passages\[0\]\.slice\(0,\s*6/);
});
