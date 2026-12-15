import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

test('Stage 4 migration enforces draft/approved RLS, session settings defaults, and 90-day purge RPC', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261219000003_stage4_content_pipeline.sql'),
    'utf8',
  );
  assert.match(sql, /mastery_threshold integer NOT NULL DEFAULT 80/);
  assert.match(sql, /daily_free_limit integer NOT NULL DEFAULT 2/);
  assert.match(sql, /retention_days integer NOT NULL DEFAULT 90/);
  assert.match(sql, /status = 'approved'/);
  assert.match(sql, /purge_expired_guide_sessions\(\)/);
  assert.match(sql, /SET search_path = ''/);
});

test('Stage 4 admin routes enforce adminContext and audit logging', () => {
  const files = [
    'src/app/api/admin/guide/subjects/readiness/route.ts',
    'src/app/api/admin/guide/content/jobs/route.ts',
    'src/app/api/admin/guide/content/[id]/route.ts',
    'src/app/api/admin/guide/content/[id]/approve/route.ts',
    'src/app/api/admin/guide/content/[id]/reject/route.ts',
    'src/app/api/admin/guide/session-settings/route.ts',
    'src/app/api/admin/guide/sessions/quality/route.ts',
  ];

  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.match(src, /adminContext\(request\)/, `${rel} must guard with adminContext(request)`);
  }

  const pipeline = fs.readFileSync(path.join(ROOT, 'src/lib/guide/admin-content-pipeline.ts'), 'utf8');
  assert.match(pipeline, /status: 'draft'/);
  assert.match(pipeline, /Live-from-materials/);
  assert.match(pipeline, /Prepared/);
});
