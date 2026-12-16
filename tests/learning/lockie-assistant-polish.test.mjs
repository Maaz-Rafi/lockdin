import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('AcademicPaperCard locks light ink CSS vars so dark theme never causes white-on-white contrast', () => {
  const card = readFileSync('src/components/guide/AcademicPaperCard.tsx', 'utf8');
  assert.match(card, /bg-\[#FDFCF8\]/);
  assert.match(card, /'--text':\s*'#202B36'/);
  assert.match(card, /From the web/);

  const floating = readFileSync('src/components/guide/FloatingLockieAssistant.tsx', 'utf8');
  assert.match(floating, /bg-\[#4F7391\].*text-white/);
  assert.match(floating, /fromWeb=\{item\.reply\.usedWebSearch\}/);
});

test('student AI usage route and UI never display rupee or cost figures', () => {
  const usageUi = readFileSync('src/components/ai/AIUsage.tsx', 'utf8');
  assert.doesNotMatch(usageUi, /₹|spentInr|spendCapInr|inference used/i);

  const usageApi = readFileSync('src/app/api/student/ai-usage/route.ts', 'utf8');
  assert.match(usageApi, /spentInr/);
  assert.match(usageApi, /safeUsage/);
});

test('Stage 5 migration defaults web_search_enabled to false and defines contextual chips with RLS', () => {
  const sql = readFileSync('supabase/migrations/20261221000004_assistant_chips_and_settings.sql', 'utf8');
  assert.match(sql, /web_search_enabled boolean NOT NULL DEFAULT false/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.lockie_contextual_chips/i);
  assert.match(sql, /ALTER TABLE public\.lockie_contextual_chips ENABLE ROW LEVEL SECURITY/i);
  assert.doesNotMatch(sql, /\bEXECUTE\s+['$]/i);
});

test('shared answer-engine exposes complete chapter outline, completeness verification, and web_search gating', () => {
  const engine = readFileSync('src/lib/guide/answer-engine.ts', 'utf8');
  assert.match(engine, /export function getCompleteChapterOutline/);
  assert.match(engine, /export function validateAnswerCompleteness/);
  assert.match(engine, /export async function generateGroundedAnswer/);
  assert.match(engine, /if \(params\.webSearchEnabled\)/);

  const assistant = readFileSync('src/lib/guide/site-assistant.ts', 'utf8');
  assert.match(assistant, /generateGroundedAnswer/);
  assert.match(assistant, /getCompleteChapterOutline/);
});
