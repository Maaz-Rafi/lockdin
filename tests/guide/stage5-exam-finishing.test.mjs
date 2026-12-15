import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

test('Stage 5 migration defines sample_paper_attempts owner-only RLS and feature gates', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261219000004_stage5_sample_papers.sql'),
    'utf8',
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.sample_paper_attempts/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /'sample_paper'/);
  assert.match(sql, /'last_points'/);
});

test('Stage 5 exam-finishing module enforces kill switches, idempotency, Launch Pass coverage, and healthy guidance', () => {
  const engine = fs.readFileSync(path.join(ROOT, 'src/lib/guide/exam-finishing.ts'), 'utf8');
  assert.match(engine, /checkSamplePaperKillSwitch/);
  assert.match(engine, /attempt\.status === 'submitted'/);
  assert.match(engine, /consumeEntitlement\(db, profile\.id, 'sample_paper'/);
  assert.match(engine, /get full sleep before the paper/i);

  const entitlements = fs.readFileSync(path.join(ROOT, 'src/lib/guide/entitlements-server.ts'), 'utf8');
  assert.match(entitlements, /'guide_session'/);
  assert.match(entitlements, /'sample_paper'/);
  assert.match(entitlements, /'last_points'/);
});
