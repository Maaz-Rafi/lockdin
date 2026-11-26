import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const dir = 'supabase/migrations';
const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
const sqls = files.map(f => ({ name: f, text: readFileSync(join(dir, f), 'utf8') }));

test('every SECURITY DEFINER function sets search_path and avoids dynamic EXECUTE', () => {
  let count = 0;
  for (const { name, text } of sqls) {
    const re = /CREATE(?:\s+OR\s+REPLACE)?\s+FUNCTION\s+([a-zA-Z0-9_.]+)\s*\([^)]*\)\s+RETURNS[\s\S]*?AS\s+\$\$([\s\S]*?)\$\$/gi;
    for (const match of text.matchAll(re)) {
      const header = match[0].slice(0, match[0].indexOf(match[2]));
      if (/SECURITY\s+DEFINER/i.test(header)) {
        count += 1;
        assert.match(header, /SET\s+search_path/i, `${name}: ${match[1]} missing SET search_path`);
        assert.equal(/\bEXECUTE\b/i.test(match[2]), false, `${name}: ${match[1]} uses dynamic EXECUTE`);
      }
    }
  }
  assert.ok(count >= 16);
});

test('realtime.messages has receive and publish guard policies for hub, inbox, and battle', () => {
  const combined = sqls.map(s => s.text).join('\n');
  for (const prefix of ['hub', 'inbox', 'battle']) {
    assert.match(combined, new RegExp(`CREATE POLICY\\s+${prefix}_receive\\s+ON\\s+realtime\\.messages`, 'i'));
    assert.match(combined, new RegExp(`CREATE POLICY\\s+${prefix}_anon_guard\\s+ON\\s+realtime\\.messages`, 'i'));
    assert.match(combined, new RegExp(`CREATE POLICY\\s+${prefix}_publish_guard\\s+ON\\s+realtime\\.messages`, 'i'));
  }
});

test('explicit no_client_access migration covers all 13 service-role-only RLS tables', () => {
  const latest = sqls.find(s => s.name === '20261127000000_explicit_rls_denial_policies.sql');
  assert.ok(latest, '20261127000000_explicit_rls_denial_policies.sql must exist');
  for (const tbl of [
    'membership_reconcile_tokens', 'academic_semesters', 'ai_openai_student_allowances',
    'battle_join_requests', 'learning_catalog_revision', 'membership_ai_budget',
    'semester_subjects', 'student_chapter_progress', 'student_xp_awards',
    'study_packs', 'study_personal_document_chunks', 'study_personal_documents', 'syllabus_documents',
  ]) {
    assert.ok(latest.text.includes(`'${tbl}'`), `Missing ${tbl} in explicit denial migration`);
  }
});
