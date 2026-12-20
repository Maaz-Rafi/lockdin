import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fingerprintQuestion,
  isBoilerplateHint,
  validateQuestionScopeAndHints,
} from '../../src/lib/guide/question-quality.ts';

test('question fingerprint normalizes whitespace and punctuation identically', () => {
  const a = fingerprintQuestion('Solve x + y = 6, and x - y = -4. What is x?');
  const b = fingerprintQuestion('solve   x + y = 6 and x - y = -4 what is x');
  assert.equal(a, b);
});

test('boilerplate hints are rejected and specific hints pass', () => {
  assert.equal(isBoilerplateHint('Focus on the core rule for Matrices and Determinants'), true);
  assert.equal(isBoilerplateHint('Check the cited slide carefully'), true);
  assert.equal(isBoilerplateHint('Too short'), true);
  assert.equal(isBoilerplateHint('Add the two equations directly to eliminate y before dividing by 2.'), false);
});

test('validateQuestionScopeAndHints rejects cross-chapter questions', () => {
  const bad = validateQuestionScopeAndHints({
    expectedChapterId: 'chapter-5-integral',
    questionChapterId: 'chapter-1-functions',
    hintLadder: ['Integrate f(x) - g(x) between the intersection limits a and b.'],
  });
  assert.equal(bad.ok, false);

  const good = validateQuestionScopeAndHints({
    expectedChapterId: 'chapter-5-integral',
    questionChapterId: 'chapter-5-integral',
    hintLadder: ['Integrate f(x) - g(x) between the intersection limits a and b.'],
  });
  assert.equal(good.ok, true);
});
