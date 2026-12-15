import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { isChapterCompleted, summarizeCanonicalProgress } from '../../src/lib/learning/progress.mjs';

test('canonical chapter progress avoids vacuous truth and keeps readiness distinct from completion', () => {
  // Zero required topics must NOT auto-complete unless manually ticked
  assert.equal(
    isChapterCompleted({ manuallyCompleted: false, requiredTopicsCount: 0, lockedTopicsCount: 0 }),
    false,
  );
  assert.equal(
    isChapterCompleted({ manuallyCompleted: true, requiredTopicsCount: 0, lockedTopicsCount: 0 }),
    true,
  );
  // All required topics locked keeps chapter complete even if manual tick removed
  assert.equal(
    isChapterCompleted({ manuallyCompleted: false, requiredTopicsCount: 3, lockedTopicsCount: 3 }),
    true,
  );

  const summary = summarizeCanonicalProgress([
    {
      subject_id: 'sub-1',
      chapter_id: 'ch-1',
      manually_completed: true,
      required_topics_count: 2,
      locked_topics_count: 0,
      weight_total: 0,
      weighted_mastery_sum: 0,
      assessed_topics_count: 0,
    },
    {
      subject_id: 'sub-1',
      chapter_id: 'ch-2',
      manually_completed: false,
      required_topics_count: 2,
      locked_topics_count: 2,
      weight_total: 4,
      weighted_mastery_sum: 340,
      assessed_topics_count: 2,
    },
  ]);

  assert.equal(summary.totalChapters, 2);
  assert.equal(summary.completedChapters, 2);
  assert.equal(summary.completionPercent, 100);
  // Weight-based readiness reflects only assessed topics (340/4 = 85), distinct from 100% completion
  assert.equal(summary.readinessPercent, 85);

  const unassessed = summarizeCanonicalProgress([
    {
      subject_id: 'sub-2',
      chapter_id: 'ch-3',
      manually_completed: true,
      required_topics_count: 0,
      locked_topics_count: 0,
      weight_total: 0,
      weighted_mastery_sum: 0,
      assessed_topics_count: 0,
    },
  ]);
  assert.equal(unassessed.completionPercent, 100);
  assert.equal(unassessed.readinessPercent, null);
  assert.equal(unassessed.readinessLabel, 'Not assessed');
});

test('Stage 1 logo, markdown, clean UI, and migration requirements hold', () => {
  assert.equal(existsSync('src/app/lockdin-logo.png'), true);
  assert.equal(existsSync('src/app/icon.png'), true);
  assert.equal(existsSync('public/lockdin-logo.png'), true);
  assert.equal(existsSync('public/lockdin-logo.webp'), true);

  const brandMark = readFileSync('src/components/layout/BrandMark.tsx', 'utf8');
  assert.match(brandMark, /@\/app\/lockdin-logo\.png/);

  const gw = readFileSync('src/components/guide/GuideWorkspace.tsx', 'utf8');
  assert.equal(gw.includes('Lockie animation intensity'), false);
  assert.match(gw, /GuideMarkdown/);

  const tdp = readFileSync('src/components/guide/TopicDepthPanel.tsx', 'utf8');
  assert.equal(tdp.includes('Draft awaiting review'), false);
  assert.match(tdp, /GuideMarkdown/);

  const sql = readFileSync('supabase/migrations/20261219000001_stage1_fixes_progress_watermarks.sql', 'utf8');
  assert.match(sql, /IF v_existing\.id IS NOT NULL THEN/);
  assert.match(sql, /canonical_chapter_progress/);
  assert.match(sql, /download_enabled boolean NOT NULL DEFAULT true/);
});
