import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normalizeLegacyTeachingOutput } from '../../src/lib/markdown/legacy-teaching-normalize.ts';

test('Bug 1a: stream-study respects studio flag instead of forcing JSON mode', () => {
  const src = readFileSync('src/lib/gemini/stream-study.mjs', 'utf8');
  assert.match(src, /studio:\s*Boolean\(options\.studio\)/);
  assert.doesNotMatch(src, /buildStudyRequest\(\{ \.\.\.options, model, studio: true \}/);
});

test('Bug 1b: hybrid-ai disables JSON mode for text calls, unwraps accidental JSON, and supports web_search', () => {
  const src = readFileSync('src/lib/guide/hybrid-ai.ts', 'utf8');
  assert.match(src, /studio:\s*Boolean\(params\.expectJson\)/);
  assert.match(src, /function unwrapAccidentalJsonContent/);
  assert.match(src, /type:\s*'web_search'/);
});

test('Bug 1c: legacy-teaching-normalize unwraps string {content} JSON while keeping LaTeX intact', () => {
  const sample = JSON.stringify({
    content: '# Machine Learning: How Machines Learn\\n\\n$$\\hat{y} = wx + b$$\\n\\n$$\\text{Loss} = (\\hat{y} - y)^2$$',
  });
  const out = normalizeLegacyTeachingOutput(sample);
  assert.ok(out.startsWith('# Machine Learning: How Machines Learn'));
  assert.doesNotMatch(out, /^\{\s*"content"/);
  assert.match(out, /\\hat\{y\}/);
  assert.match(out, /\\text\{Loss\}/);
});

test('Bug 1d: session-engine loads full chapter PPTs, targets 2000+ words with no maximum, enables web search when thin', () => {
  const src = readFileSync('src/lib/guide/session-engine.ts', 'utf8');
  assert.match(src, /\.limit\(25\)/);
  assert.match(src, /\.limit\(250\)/);
  assert.match(src, /\.slice\(0, 24\)/);
  assert.match(src, /minimum 2,000 words\*\*, and no maximum/i);
  assert.match(src, /enableWebSearch:\s*notesAreThin/);
  assert.match(src, /maxOutputTokens:\s*14000/);
  assert.match(src, /timeoutMs:\s*150000/);
});

test('Bug 2: duplicate Topic Graph removed from AdminSidebar and route redirects cleanly', () => {
  const sidebar = readFileSync('src/components/layout/AdminSidebar.tsx', 'utf8');
  assert.doesNotMatch(sidebar, /\/admin\/topic-graph/);
  const page = readFileSync('src/app/admin/topic-graph/page.tsx', 'utf8');
  assert.match(page, /redirect\('\/admin\/guide\?tab=graph'\)/);
});

test('Bug 3: explain-server resolves admin email to UUID before writing requested_by and activity_log', () => {
  const src = readFileSync('src/lib/guide/explain-server.ts', 'utf8');
  assert.match(src, /requested_by:\s*string \| null/);
  assert.match(src, /adminProfileId/);
  assert.match(src, /requested_by:\s*adminProfileId/);
  assert.match(src, /userId:\s*adminProfileId/);
});
