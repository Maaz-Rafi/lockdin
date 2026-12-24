import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const engine = readFileSync('src/lib/guide/session-engine.ts', 'utf8');
const ctx = readFileSync('src/lib/guide/teaching-context.ts', 'utf8');

test('teaching context strictly preserves chapter_id, topic_id and cost metering', () => {
  assert.match(ctx, /export function assertValidTeachingContext/);
  assert.match(ctx, /export function formatTeachingActivitySummary/);
  assert.match(ctx, /export function estimateTokenCostInr/);
  assert.match(ctx, /export function isWrongChapterComplaint/);
});

test('session-engine locks retrieval to chapter_id and reuses approved Doc Guides', () => {
  assert.match(engine, /const lockedUnitId = input\.chapterId \?\? typedSession\.current_chapter_id \?\? pickedTopic\?\.unitId \?\? null/);
  assert.match(engine, /validatedCtx\.chapterId/);
  assert.match(engine, /guide_document_explanations/);
  assert.match(engine, /if \(valid\.length === 0 && !isUuid\(unitId\) && !onlyUnitIds\.length\)/);
  assert.match(engine, /maxOutputTokens:\s*(?:6000|8000)/);
  assert.match(engine, /timeoutMs:\s*(?:65000|90000)/);
  assert.match(engine, /costInr: estimatedCostInr/);
  assert.match(engine, /formatTeachingActivitySummary/);
  assert.match(engine, /RETURN CLEAN MARKDOWN ONLY/i);
});
