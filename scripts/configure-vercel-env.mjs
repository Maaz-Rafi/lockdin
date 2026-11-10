// Sends values through stdin to the official CLI; never place secrets in arguments, Git, or output.
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import nextEnv from '@next/env';

try {
  const [cliEntry, productionUrl, expectedOrgId] = process.argv.slice(2);
  const origin = new URL(productionUrl);
  if (!cliEntry || origin.protocol !== 'https:' || origin.username || origin.password || !expectedOrgId) throw new Error();
  const link = JSON.parse(await readFile('.vercel/project.json', 'utf8'));
  if (!link.projectId || link.orgId !== expectedOrgId) throw new Error();
  nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
  const required = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'ADMIN_EMAIL', 'ADMIN_PASSWORD_HASH', 'ADMIN_SESSION_SECRET'];
  if (required.some(name => !process.env[name]?.trim())) throw new Error();
  const values = new Map(required.map(name => [name, process.env[name]]));
  values.set('NEXT_PUBLIC_APP_URL', origin.origin);
  for (const name of ['LEARNING_WORKER_TOKEN_HASH', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'AI_DAILY_QUOTA_ADMIN', 'AI_DAILY_QUOTA_STUDENT']) {
    if (process.env[name]?.trim() && !/^(your-|YOUR_)/.test(process.env[name])) values.set(name, process.env[name]);
  }
  for (const [name, value] of values) {
    const sensitive = !name.startsWith('NEXT_PUBLIC_') && name !== 'GEMINI_MODEL' && !name.startsWith('AI_DAILY_QUOTA_');
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [cliEntry, 'env', 'add', name, '--environment', 'production', '--project', link.projectId, '--scope', link.orgId, sensitive ? '--sensitive' : '--no-sensitive', '--force', '--yes'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      // CLI output is deliberately discarded: failures must never echo a credential back to this chat.
      child.stdout.resume(); child.stderr.resume();
      child.on('error', reject); child.on('close', resolve);
      child.stdin.on('error', () => {});
      child.stdin.end(value);
    });
    if (code !== 0) { console.error(`Could not configure ${name}. Check Vercel sign-in and project access. No values were printed.`); process.exitCode = 1; break; }
    console.log(`Configured ${name} (${sensitive ? 'secret' : 'config'}) for production.`);
  }
} catch {
  console.error('Environment setup stopped. Verify the CLI entry path, production URL, confirmed Vercel scope, project link, and local required variables. No values were printed.');
  process.exitCode = 1;
}
