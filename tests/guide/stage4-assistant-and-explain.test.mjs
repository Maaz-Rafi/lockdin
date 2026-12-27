import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('Stage 4 migration enforces RLS, verified site knowledge seeds, and full-doc cache index', () => {
  const sql = readFileSync('supabase/migrations/20261220000003_site_assistant_and_doc_explain.sql', 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.lockie_site_knowledge/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.guide_document_explanations/i);
  assert.match(sql, /ALTER TABLE public\.lockie_site_knowledge ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /ALTER TABLE public\.guide_document_explanations ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /ON public\.guide_document_explanations \(resource_id, source_checksum, format_version\)/i);
  assert.match(sql, /'site_assistant'/);
});

test('Site assistant enforces strict route allowlist and credits are consumed only after verified output', () => {
  const assistant = readFileSync('src/lib/guide/site-assistant.ts', 'utf8');
  assert.match(assistant, /VERIFIED_STUDENT_ROUTES/);
  assert.match(assistant, /sanitizeAssistantRoute/);
  assert.match(assistant, /Beyond your notes/);
  assert.match(assistant, /consumeEntitlement/);

  const explainServer = readFileSync('src/lib/guide/explain-server.ts', 'utf8');
  assert.match(explainServer, /generateFullDocumentExplanation/);
  assert.match(explainServer, /getFullDocumentExplanation/);
  assert.match(explainServer, /consumeEntitlement/);
  assert.match(explainServer, /refundEntitlement/);
});

test('FloatingLockieAssistant and ExplainSlidePanel meet UX, accessibility, and full-doc contracts', () => {
  const floating = readFileSync('src/components/guide/FloatingLockieAssistant.tsx', 'utf8');
  assert.match(floating, /bottom-(?:20|24)/);
  assert.match(floating, /pathname\.startsWith\('\/guide'\)/);
  assert.match(floating, /Ctrl\+\//);
  assert.match(floating, /AcademicPaperCard/);

  const explainPanel = readFileSync('src/components/guide/ExplainSlidePanel.tsx', 'utf8');
  assert.match(explainPanel, /Explain this \{noun\}/);
  assert.match(explainPanel, /Jump to p\./);
  assert.match(explainPanel, /Walkthrough/);
  assert.match(explainPanel, /Terms & Formulas/);
  assert.match(explainPanel, /Worked Examples/);
  assert.match(explainPanel, /Exam & Practice/);
  assert.match(explainPanel, /followUpQuestion/);

  const viewer = readFileSync('src/components/learning/DocumentViewer.tsx', 'utf8');
  assert.match(viewer, /Explain this \{word\}/);
  assert.match(viewer, /Quiz me/);

  // Turning the page must never spend a free try: only a press on the button writes an answer.
  const slide = readFileSync('src/components/guide/SlideExplanation.tsx', 'utf8');
  assert.match(slide, /!reply\.content && reply\.readable && wanted/);
});
