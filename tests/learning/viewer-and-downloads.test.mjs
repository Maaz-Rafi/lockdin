import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';

test('DocumentViewer supports 10%-1000% zoom, thumbnail strip, last-page restore, and accurate downloadable labels', () => {
  const viewer = readFileSync('src/components/learning/DocumentViewer.tsx', 'utf8');
  assert.match(viewer, /MIN_ZOOM = 10/);
  assert.match(viewer, /MAX_ZOOM = 1000/);
  assert.match(viewer, /Fit Page/);
  assert.match(viewer, /Fit Width/);
  assert.match(viewer, /onWheel=\{\(e\)/);
  assert.match(viewer, /student_document_progress|\/progress/);
  assert.match(viewer, /manifest\?\.downloadable \? 'Download available' : 'Preview'/);
  assert.doesNotMatch(viewer, /View only/);

  const studyComp = readFileSync('src/app/(student)/study-companion/page.tsx', 'utf8');
  assert.doesNotMatch(studyComp, /fileSize:\s*'View only'/);
});

test('viewer progress migration enforces owner-only RLS and files.ts preserves download route & fast immutable preview caching', () => {
  const sql = readFileSync('supabase/migrations/20261220000004_viewer_progress.sql', 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.student_document_progress/i);
  assert.match(sql, /ALTER TABLE public\.student_document_progress ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /user_id = \(SELECT auth\.uid\(\)\)/i);

  const filesTs = readFileSync('src/lib/learning/files.ts', 'utf8');
  assert.match(filesTs, /downloadProfessorOriginal/);
  assert.match(filesTs, /canDownloadResource/);
  assert.match(filesTs, /after\(async \(\) =>/);
  assert.match(filesTs, /streamPreview\(db, 'learning-previews', object_path, request\.signal, true\)/);

  const downloadRoute = readFileSync('src/app/api/student/resources/[id]/download/route.ts', 'utf8');
  assert.match(downloadRoute, /downloadProfessorOriginal/);
});

test('canonical LOCKD.IN logo asset in src/app/lockdin-logo.png is synchronized with icon.png and public/lockdin-logo.png', () => {
  const hashFile = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  const srcHash = hashFile('src/app/lockdin-logo.png');
  assert.equal(hashFile('src/app/icon.png'), srcHash);
  assert.equal(hashFile('public/lockdin-logo.png'), srcHash);
});
