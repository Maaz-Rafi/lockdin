import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  GEMINI_STUDENT_DAILY_LIMITS,
  isHybridGeminiEnabled,
  resolveStudentHybridChain,
} from '../../src/lib/ai/student-runtime-policy.mjs';

const ROOT = process.cwd();

test('Hybrid Guide AI: resolves lite, flash, and frontier chains across all 4 Gemini models with daily cap filtering', () => {
  assert.equal(isHybridGeminiEnabled({
    provider: 'openai',
    isStudent: true,
    hybridGeminiApproved: true,
    hasGeminiKey: true,
  }), true);

  const liteChain = resolveStudentHybridChain({ task: 'flashcards', preferredTier: 'lite' });
  assert.deepEqual(liteChain, ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash']);

  const flashChain = resolveStudentHybridChain({ task: 'source-guide', preferredTier: 'flash' });
  assert.deepEqual(flashChain, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite']);

  const frontierChain = resolveStudentHybridChain({ task: 'study-pack', preferredTier: 'frontier' });
  assert.deepEqual(frontierChain, ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);

  // Exhausting daily caps removes only exhausted models and cascades cleanly
  const exhausted = resolveStudentHybridChain({
    task: 'study-pack',
    preferredTier: 'frontier',
    usageByModel: {
      'gemini-4-hydrogen': GEMINI_STUDENT_DAILY_LIMITS['gemini-4-hydrogen'],
      'gemini-3.8-flash': GEMINI_STUDENT_DAILY_LIMITS['gemini-3.8-flash'],
    },
  });
  assert.deepEqual(exhausted, ['gemini-3.6-flash', 'gemini-3.5-flash-lite']);

  // Exhausting all 4 returns empty chain so hybrid-ai.ts falls back cleanly to OpenAI
  const allCapped = resolveStudentHybridChain({
    task: 'study-pack',
    preferredTier: 'frontier',
    usageByModel: { ...GEMINI_STUDENT_DAILY_LIMITS },
  });
  assert.deepEqual(allCapped, []);
});

test('Hybrid Guide AI: Guide teaching, Site Assistant, Explain This & Memory Lab use the hybrid cascade, and quiz questions stay OpenAI-only', () => {
  const hybridSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/hybrid-ai.ts'), 'utf8');
  const sessionSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/session-engine.ts'), 'utf8');
  const answerSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/answer-engine.ts'), 'utf8');
  const explainSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/explain-server.ts'), 'utf8');
  const memorySrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/memory-lab.ts'), 'utf8');
  const academicSrc = fs.readFileSync(path.join(ROOT, 'src/lib/guide/academic-questions.ts'), 'utf8');

  assert.match(hybridSrc, /tryGeminiCascade/);
  assert.match(hybridSrc, /client\.responses\.create/);
  assert.match(sessionSrc, /runHybridGuideText/);
  assert.match(answerSrc, /runHybridGuideJson/);
  assert.match(explainSrc, /runHybridGuideText/);
  assert.match(explainSrc, /runHybridGuideJson/);
  assert.match(memorySrc, /runHybridGuideJson/);
  // Questions go through the shared budgeted client, under a task the router never sends to Gemini
  assert.match(academicSrc, /runHybridGuideJson/);
  assert.match(academicSrc, /task: 'quiz'/);
  assert.deepEqual(resolveStudentHybridChain({ task: 'quiz', preferredTier: 'flash', usageByModel: {}, disabledModels: [] }), []);
});
