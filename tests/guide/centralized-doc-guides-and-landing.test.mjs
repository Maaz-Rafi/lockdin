import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p) => readFileSync(p, 'utf8');

test('front page adds GPU-only motion choreography with reduced-motion support', () => {
  const motion = read('src/components/landing/LandingMotion.tsx');
  const css = read('src/app/globals.css');
  const page = read('src/app/page.tsx');

  assert.match(motion, /export function ScrollReveal/);
  assert.match(motion, /export function TiltStickerCard/);
  assert.match(motion, /prefers-reduced-motion: reduce/);
  assert.match(css, /@keyframes lpNavDrop/);
  assert.match(css, /@keyframes lpHeroRise/);
  assert.match(css, /@keyframes lpGlowDrift/);
  assert.match(css, /@keyframes lpFloat/);
  assert.match(css, /\.lp-reveal\[data-revealed='true'\]/);
  assert.match(page, /<ScrollReveal/);
  assert.match(page, /<TiltStickerCard/);
  assert.match(page, /lp-glow-drift/);
});

test('admin explain-server forces gpt-6.1-terra and exposes shared guide helpers', () => {
  const explain = read('src/lib/guide/explain-server.ts');
  assert.match(explain, /export async function upsertSharedDocumentExplanation/);
  assert.match(explain, /export function formatGuideSectionsAsKnowledge/);
  assert.match(explain, /export async function generateAdminDocumentExplanation/);
  assert.match(explain, /model = 'gpt-6\.1-terra'/);
  assert.match(explain, /approvedGuideContext/);
  assert.match(explain, /maxOutput: 12000/);
});

test('admin content API supports POST generate, full 5-section PATCH edit, and student-draft promotion', () => {
  const route = read('src/app/api/admin/guide/content/route.ts');
  assert.match(route, /export async function POST/);
  assert.match(route, /generateAdminDocumentExplanation/);
  assert.match(route, /gpt-6\.1-terra/);
  assert.match(route, /sections_json: nextSections/);
  assert.match(route, /approveAfterSave/);
  assert.match(route, /body\(request, 262144\)/);
  assert.match(route, /guideStatus:/);
});

test('Guide-first RAG checks approved guide_document_explanations before raw document_chunks', () => {
  const engine = read('src/lib/guide/answer-engine.ts');
  assert.match(engine, /guide_document_explanations/);
  assert.match(engine, /\.eq\('is_shared', true\)/);
  assert.match(engine, /\.eq\('status', 'approved'\)/);
  assert.match(engine, /asksSpecificSlide/);
  assert.match(engine, /rawResourceIds/);
});

test('Admin UI provides 5-tab Doc Guides editor, Terra generator, and Resources quick link', () => {
  const queue = read('src/components/admin/AdminGuideContentQueue.tsx');
  const consoleUi = read('src/components/admin/AdminGuideConsole.tsx');
  const manager = read('src/components/learning/MaterialManager.tsx');

  assert.match(queue, /Generate with gpt-6\.1-terra/);
  assert.match(queue, /Student-triggered draft/);
  assert.match(queue, /Approved & Live for All/);
  assert.match(queue, /Save & Approve for Everyone/);
  assert.match(queue, /Walkthrough \(/);
  assert.match(queue, /Terms & Formulas \(/);
  assert.match(queue, /Worked Examples \(/);
  assert.match(queue, /Exam & Practice \(/);
  assert.match(consoleUi, /URLSearchParams\(window\.location\.search\)\.get\('tab'\)/);
  assert.match(manager, /\/admin\/guide\?tab=content&resource=/);
});
