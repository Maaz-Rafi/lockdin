import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalDbUrl, filterManagedRoles } from '../../scripts/rehearse-local-restore.mjs';

test('filterManagedRoles strips Supabase-managed role statements (including quoted names) without touching custom roles', () => {
  const sample = [
    'ALTER ROLE supabase_admin WITH SUPERUSER;',
    'ALTER ROLE "supabase_admin" SET "statement_timeout" TO \'0\';',
    'CREATE ROLE supabase_auth_admin;',
    'CREATE ROLE custom_app_role;',
  ].join('\n');
  const { sql, filteredCount } = filterManagedRoles(sample);
  assert.equal(filteredCount, 3);
  assert.equal(sql.trim(), 'CREATE ROLE custom_app_role;');
});

test('assertLocalDbUrl accepts localhost/127.0.0.1 and rejects remote hosts', () => {
  assert.doesNotThrow(() => assertLocalDbUrl('postgresql://postgres:postgres@127.0.0.1:54322/postgres'));
  assert.doesNotThrow(() => assertLocalDbUrl('postgresql://postgres:postgres@localhost:54322/postgres'));
  assert.throws(() => assertLocalDbUrl('postgresql://postgres:pw@db.cbspfkhtjigovxjhfrst.supabase.co:5432/postgres'));
  assert.throws(() => assertLocalDbUrl('not-a-url'));
});
