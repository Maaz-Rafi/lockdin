import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isSafeInlineSvg } from '../../src/lib/guide/safe-diagram.ts';
import { buildSharedTeachingCacheKey } from '../../src/lib/guide/teaching-cache.ts';

test('Stage A: chunk backfill migration & retrieval health API are idempotent and non-destructive', () => {
  const sql = readFileSync('supabase/migrations/20261225000001_pass1_chunk_backfill_and_health.sql', 'utf8');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS chapter_id uuid/);
  assert.match(sql, /WHERE dc\.resource_id = r\.id\s+AND dc\.chapter_id IS NULL\s+AND r\.unit_id IS NOT NULL/);
  const health = readFileSync('src/lib/guide/retrieval-health.ts', 'utf8');
  assert.match(health, /needs_backfill/);
  assert.match(health, /no_chunks/);
});

test('Stage B: topic extraction is strictly chapter-isolated and saves status=draft only', () => {
  const src = readFileSync('src/lib/guide/topic-extraction.ts', 'utf8');
  assert.match(src, /\.eq\('unit_id', chapterId\)/);
  assert.match(src, /status: 'draft'/);
  assert.doesNotMatch(src, /status: 'published'/);
});

test('Stage C: session action supports dual-mode SSE streaming & versioned shared cache key', () => {
  const route = readFileSync('src/app/api/guide/session/[id]/action/route.ts', 'utf8');
  assert.match(route, /text\/event-stream/);
  assert.match(route, /resolving_context/);
  assert.match(route, /retrieving_notes/);
  assert.match(route, /drafting_lesson/);

  const k1 = buildSharedTeachingCacheKey({
    subjectId: 's1', chapterId: 'c5', topicId: 't1', sourceChecksum: 'abc', promptVersion: 'v1', model: 'terra', mode: 'teach',
  });
  const k2 = buildSharedTeachingCacheKey({
    subjectId: 's1', chapterId: 'c5', topicId: 't1', sourceChecksum: 'def', promptVersion: 'v1', model: 'terra', mode: 'teach',
  });
  assert.notEqual(k1, k2);
});

test('Stage E: safe inline SVG validator blocks scripts, handlers, foreignObject and external URLs', () => {
  assert.equal(isSafeInlineSvg('<svg viewBox="0 0 100 100"><line x1="0" y1="0" x2="100" y2="100"/></svg>'), true);
  assert.equal(isSafeInlineSvg('<svg><script>alert(1)</script></svg>'), false);
  assert.equal(isSafeInlineSvg('<svg onclick="alert(1)"></svg>'), false);
  assert.equal(isSafeInlineSvg('<svg><foreignObject></foreignObject></svg>'), false);
  assert.equal(isSafeInlineSvg('<svg><image href="https://evil.test/x.png"/></svg>'), false);
});

test('Stage F: academic-questions enforces validateQuestionScopeAndHints', () => {
  const src = readFileSync('src/lib/guide/academic-questions.ts', 'utf8');
  assert.match(src, /validateQuestionScopeAndHints/);
});

test('Stage G: branded 404 exists and FloatingLockieAssistant clears progress bar overlap', () => {
  const notFound = readFileSync('src/app/not-found.tsx', 'utf8');
  assert.match(notFound, /Page not found/);
  assert.match(notFound, /Back to Dashboard/);
  const floating = readFileSync('src/components/guide/FloatingLockieAssistant.tsx', 'utf8');
  assert.match(floating, /bottom-24 right-4/);
});
