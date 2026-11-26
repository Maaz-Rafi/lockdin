// Local-only restore preparation & rehearsal helper. Never targets hosted Production or Staging.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const MANAGED_ROLE_RE = /^(?:CREATE|ALTER)\s+ROLE\s+"?(?:supabase_admin|supabase_auth_admin|supabase_storage_admin|supabase_realtime_admin|supabase_replication_admin|postgres)"?\b/i;

export function filterManagedRoles(sql) {
  const lines = sql.split(/\r?\n/);
  const kept = [];
  let filteredCount = 0;
  for (const line of lines) {
    if (MANAGED_ROLE_RE.test(line.trim())) {
      filteredCount += 1;
    } else {
      kept.push(line);
    }
  }
  return { sql: kept.join('\n'), filteredCount };
}

export function assertLocalDbUrl(dbUrl) {
  let parsed;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error('Invalid local database URL.');
  }
  if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) {
    throw new Error(`Refusing restore against non-local host: ${parsed.hostname}`);
  }
}

async function main() {
  const backupDir = resolve(process.argv[2] || join(process.env.LOCALAPPDATA || '', 'LOCKD.IN Private Backups', 'production-20261123-182149'));
  const dbUrl = process.env.LOCAL_SUPABASE_DB_URL || '';
  assertLocalDbUrl(dbUrl);

  for (const file of ['roles.sql', 'schema.sql', 'data.sql']) {
    if (!existsSync(join(backupDir, file))) throw new Error(`Missing backup file: ${file}`);
  }

  const workDir = join(backupDir, '.rehearsal-filtered');
  await mkdir(workDir, { recursive: true });
  const rawRoles = await readFile(join(backupDir, 'roles.sql'), 'utf8');
  const { sql: safeRoles, filteredCount } = filterManagedRoles(rawRoles);
  await writeFile(join(workDir, 'roles.filtered.sql'), safeRoles);
  console.log(JSON.stringify({ prepared: true, filteredManagedRoleStatements: filteredCount }));

  for (const [label, filePath] of [
    ['roles', join(workDir, 'roles.filtered.sql')],
    ['schema', join(backupDir, 'schema.sql')],
    ['data', join(backupDir, 'data.sql')],
  ]) {
    const res = spawnSync('psql', [dbUrl, '-v', 'ON_ERROR_STOP=1', '-f', filePath], { encoding: 'utf8' });
    if (res.status !== 0) {
      throw new Error(`Restore failed at ${label}: ${res.stderr?.slice(0, 500)}`);
    }
  }
  console.log(JSON.stringify({ status: 'LOCAL_RESTORE_COMPLETE' }));
}

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  await main();
}
