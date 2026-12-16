import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('universal semester scoping migration defines RLS, rollout RPC, and current_semester_id cleanly', () => {
  const sql = readFileSync('supabase/migrations/20261220000002_universal_semester_scoping.sql', 'utf8');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS current_semester_id uuid/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.app_semester_settings/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.student_semester_notices/i);
  assert.match(sql, /ALTER TABLE public\.student_semester_notices ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.apply_latest_semester_rollout\(\)[\s\S]*SET search_path = ''/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.apply_latest_semester_rollout\(\) TO service_role/i);
  assert.doesNotMatch(sql, /EXECUTE\s+['$]/i);
});

test('server catalogs and search endpoints scope content to effective student semester', () => {
  const semesterScope = readFileSync('src/lib/learning/semester-scope.ts', 'utf8');
  assert.match(semesterScope, /getEffectiveStudentSemester/);
  assert.match(semesterScope, /checkCrossSemesterDeepLink/);

  const learningServer = readFileSync('src/lib/learning/server.ts', 'utf8');
  assert.match(learningServer, /getViewingSemester|getEffectiveStudentSemester/);

  const featuredExams = readFileSync('src/app/api/exams/featured/route.ts', 'utf8');
  assert.match(featuredExams, /getEffectiveStudentSemester/);

  const materialAdmin = readFileSync('src/lib/learning/material-admin.ts', 'utf8');
  assert.match(materialAdmin, /The selected subject does not belong to the active semester filter/);
});

test('student cross-semester deep link shows switch prompt and admin console uses global semester filter', () => {
  const browser = readFileSync('src/components/learning/LearningBrowser.tsx', 'utf8');
  assert.match(browser, /Switch semester to view\?/);
  assert.match(browser, /\/api\/student\/semester\?checkSlug=/);

  const adminLayout = readFileSync('src/app/admin/layout.tsx', 'utf8');
  assert.match(adminLayout, /AdminSemesterProvider/);
  assert.match(adminLayout, /AdminSemesterSelector/);

  const semManager = readFileSync('src/components/learning/SemesterManager.tsx', 'utf8');
  assert.match(semManager, /Make Current|Make Latest/);
  assert.match(semManager, /activate_latest/);
});
