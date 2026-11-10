// This audit reads the credential in memory only. Never print it, its encodings, or matching file contents.
import nextEnv from '@next/env';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function git(args, input) {
  const result = spawnSync('git', args, { input, maxBuffer: 256 * 1024 * 1024 });
  if (result.status !== 0) throw new Error('Git audit failed.');
  return result.stdout;
}
async function filesUnder(directory) {
  const result = [];
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return result; throw error; }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await filesUnder(path));
    else if (entry.isFile()) result.push(path);
  }
  return result;
}

try {
  nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const names = process.argv.includes('--all-private')
    ? ['SUPABASE_SERVICE_ROLE_KEY', 'ADMIN_PASSWORD_HASH', 'ADMIN_SESSION_SECRET', 'GEMINI_API_KEY', 'GOOGLE_CLIENT_SECRET', 'VERCEL_OIDC_TOKEN', 'VERCEL_TOKEN', 'LEARNING_WORKER_TOKEN_HASH']
    : ['SUPABASE_SERVICE_ROLE_KEY'];
  try { const workerEnv = await readFile('.env.worker.local','utf8'); const workerToken = workerEnv.match(/^WORKER_TOKEN=(.+)$/m)?.[1]?.trim(); if (workerToken) process.env.LOCKDIN_PRIVATE_WORKER_TOKEN = workerToken; } catch (error) { if(error.code!=='ENOENT') throw error; }
  if(process.env.LOCKDIN_PRIVATE_WORKER_TOKEN) names.push('LOCKDIN_PRIVATE_WORKER_TOKEN');
  const credentials = names.map(name => process.env[name]?.trim()).filter(Boolean);
  const needles = [...new Set(credentials.flatMap(value => [value, encodeURIComponent(value), JSON.stringify(value).slice(1, -1), Buffer.from(value).toString('base64')]))].map(value => Buffer.from(value));
  const containsKey = buffer => needles.some(needle => buffer.includes(needle));
  const trackedFiles = git(['ls-files', '-z']).toString().split('\0').filter(Boolean);
  const worktreeFiles = [...new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']).toString().split('\0').filter(Boolean))];
  const clientFiles = [...await filesUnder('.next/static'), ...await filesUnder('.next/dev/static')];
  const logFiles = [...await filesUnder('.next/dev/logs'), ...await filesUnder('.next/logs')];
  for (const entry of await readdir('.', { withFileTypes: true })) if (entry.isFile() && entry.name.endsWith('.log')) logFiles.push(entry.name);
  async function matches(paths) {
    let count = 0;
    for (const path of paths) {
      try { if ((await stat(path)).isFile() && containsKey(await readFile(path))) count++; }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    return count;
  }
  // Include every reachable Git object and staged blob, even if the worktree file was changed afterward.
  const objects = new Set(git(['rev-list', '--objects', '--all']).toString().split('\n').filter(Boolean).map(line => line.split(' ')[0]));
  for (const entry of git(['ls-files', '--stage', '-z']).toString().split('\0')) {
    const match = entry.match(/^[0-7]{6} ([a-f0-9]+) [0-3]\t/);
    if (match) objects.add(match[1]);
  }
  const blobs = objects.size ? git(['cat-file', '--batch'], [...objects].join('\n') + '\n') : Buffer.alloc(0);
  let gitBlobMatches = 0;
  for (let offset = 0; offset < blobs.length;) {
    const end = blobs.indexOf(10, offset);
    if (end < 0) throw new Error('Incomplete Git audit.');
    const [, type, sizeText] = blobs.subarray(offset, end).toString().split(' ');
    const size = Number(sizeText);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('Invalid Git audit data.');
    if (type === 'blob' && containsKey(blobs.subarray(end + 1, end + 1 + size))) gitBlobMatches++;
    offset = end + 1 + size + 1;
  }
  const ignored = spawnSync('git', ['check-ignore', '--no-index', '-q', '--', '.env.local']).status === 0;
  const result = {
    keyConfigured: Boolean(key),
    credentialsChecked: credentials.length,
    publicEnvironmentContainsKey: Object.entries(process.env).some(([name, value]) => name.startsWith('NEXT_PUBLIC_') && containsKey(Buffer.from(value || ''))),
    clientAssetsScanned: clientFiles.length,
    clientAssetMatches: await matches(clientFiles),
    applicationLogMatches: await matches(logFiles),
    gitWorktreeMatches: await matches(worktreeFiles),
    gitBlobMatches,
    envLocalIgnored: ignored,
    envLocalTracked: trackedFiles.includes('.env.local'),
  };
  if (process.argv.includes('--live')) {
    const origin = 'http://localhost:3001';
    let responseMatches = 0;
    let guardsPassed = true;
    for (const [path, options, expectedStatus] of [
      ['/admin-login', {}, 200],
      ['/login', {}, 200],
      ['/api/admin/users', {}, 401],
      ['/api/admin/users/00000000-0000-0000-0000-000000000000', { method: 'PATCH', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'approved' }) }, 401],
    ]) {
      const response = await fetch(origin + path, { ...options, redirect: 'manual', signal: AbortSignal.timeout(30000) });
      if (response.status !== expectedStatus) guardsPassed = false;
      if (containsKey(Buffer.from(await response.text()))) responseMatches++;
    }
    result.liveResponseMatches = responseMatches;
    result.liveAnonymousGuardsPassed = guardsPassed;
    // Development routes can emit additional browser chunks while the live requests compile.
    const servedClientFiles = [...await filesUnder('.next/static'), ...await filesUnder('.next/dev/static')];
    result.clientAssetsScanned = servedClientFiles.length;
    result.clientAssetMatches = await matches(servedClientFiles);
    result.applicationLogMatches = await matches([...logFiles, ...await filesUnder('.next/dev/logs')]);
    if (responseMatches || !guardsPassed) process.exitCode = 1;
  }
  console.log(JSON.stringify(result));
  if (result.publicEnvironmentContainsKey || result.clientAssetMatches || result.applicationLogMatches || result.gitWorktreeMatches || result.gitBlobMatches || !result.envLocalIgnored || result.envLocalTracked) process.exitCode = 1;
} catch {
  console.error('Approval credential audit could not complete. No credential values or file contents were printed.');
  process.exitCode = 1;
}
