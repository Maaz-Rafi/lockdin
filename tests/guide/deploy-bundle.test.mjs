import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('the one-run apply file is the three migrations, in order, and the check', () => {
  const bundle = read('supabase/checks/deploy_B_apply.sql');
  const files = [
    '20261226000001_study_cards_and_lesson_cache.sql',
    '20261226000002_fix_feature_entitlement.sql',
    '20261227000001_one_ai_limit_per_student.sql',
  ];
  let from = 0;
  for (const file of files) {
    const at = bundle.indexOf(read(`supabase/migrations/${file}`).trimEnd(), from);
    assert.ok(at >= from, `${file} is missing from deploy_B_apply.sql or out of order`);
    from = at;
  }
  const check = read('supabase/checks/production_schema_check.sql').trimEnd().replace(/;$/, '');
  assert.ok(bundle.includes(check), 'deploy_B_apply.sql has an old copy of the schema check');
  assert.ok(read('supabase/checks/deploy_A_snapshot_and_check.sql').includes(check + ';'));
});

test('the snapshot is private and cannot be overwritten', () => {
  const sql = read('supabase/checks/deploy_A_snapshot_and_check.sql');
  assert.match(sql, /^create schema predeploy_20261223;$/m);
  assert.doesNotMatch(sql, /if not exists/i);
  assert.match(sql, /revoke all on all tables in schema predeploy_20261223 from public, anon, authenticated/);
});

test('the undo never deletes saved cards', () => {
  const sql = read('supabase/checks/deploy_ROLLBACK.sql').replace(/^\s*--.*$/gm, '');
  assert.doesNotMatch(sql, /drop\s+table|delete\s+from|truncate/i);
});
