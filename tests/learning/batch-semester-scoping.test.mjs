import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('batches and strict scoping migration defines batches, constraints, and transactional rollouts', () => {
  const sql = readFileSync('supabase/migrations/20261221000001_batches_and_strict_scoping.sql', 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.batches/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES public\.batches/i);
  assert.match(sql, /current_semester_id uuid/i);
  assert.match(sql, /validate_batch_current_semester\(\)[\s\S]*SET search_path = ''/i);
  assert.match(sql, /apply_batch_semester_rollout\(p_batch_id uuid\)[\s\S]*SET search_path = ''/i);
  assert.match(sql, /tick_batch_semester_rollouts\(\)[\s\S]*SET search_path = ''/i);
  assert.doesNotMatch(sql, /\bEXECUTE\s+['$]/i);
});

test('zero-leak semester-scope enforces explicit semester/batch matching without falling back to all subjects', () => {
  const scope = readFileSync('src/lib/learning/semester-scope.ts', 'utf8');
  assert.match(scope, /export async function getStudentBatch/);
  assert.match(scope, /export async function getMySemester/);
  assert.match(scope, /export async function getViewingSemester/);
  assert.match(scope, /export async function updateStudentMySemester/);
  assert.match(scope, /export async function resolveResourceSemester/);
  assert.doesNotMatch(scope, /allowedSubjectIds\.size\s*===\s*0[\s\S]{0,80}return\s+subjects/);
});

test('student and admin routes use service-role semester scoping and support batches + bulk subjects', () => {
  const profileRoute = readFileSync('src/app/api/student/profile/route.ts', 'utf8');
  assert.match(profileRoute, /updateStudentMySemester/);
  assert.match(profileRoute, /latestProfile/);

  const rescueRoute = readFileSync('src/app/api/student/rescue/route.ts', 'utf8');
  assert.match(rescueRoute, /getEffectiveStudentSemester/);
  assert.match(rescueRoute, /allowedSubjectIds\.has/);

  const battles = readFileSync('src/lib/learning/battles.ts', 'utf8');
  assert.match(battles, /getEffectiveStudentSemester/);
  assert.match(battles, /allowedSubjectIds\.has\(subject\)/);

  const community = readFileSync('src/lib/learning/community.ts', 'utf8');
  assert.match(community, /allowedSubjectIds\.has\(subjectId\)/);

  const search = readFileSync('src/app/api/student/search/route.ts', 'utf8');
  assert.match(search, /subjects\.has\(post\.subject_id\)/);

  const adminSemesters = readFileSync('src/app/api/admin/semesters/route.ts', 'utf8');
  assert.match(adminSemesters, /action === 'create-batch'/);
  assert.match(adminSemesters, /input\.semester_id \?\? input\.id/);

  const adminLearning = readFileSync('src/lib/learning/admin.ts', 'utf8');
  assert.match(adminLearning, /action === 'bulk'/);
  assert.match(adminLearning, /semester_subjects/);
});

test('student settings and learning browser separate My Semester from temporary Viewing Filter', () => {
  const settings = readFileSync('src/app/(student)/settings/page.tsx', 'utf8');
  assert.match(settings, /Your semester decides what you see across LOCKD\.IN/);
  assert.match(settings, /invalidateLearningCache/);

  const browser = readFileSync('src/components/learning/LearningBrowser.tsx', 'utf8');
  assert.match(browser, /viewingSemesterId/);
  assert.match(browser, /Browse temporarily/);
  assert.match(browser, /Return to My Semester/);
});
