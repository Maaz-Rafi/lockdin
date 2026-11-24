import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { startSupabaseFixture } from '../auth/supabase-fixture.mjs';
import { hashPassword } from '../../src/lib/auth/password.mjs';

// Playwright runs the real app against the same in-memory Supabase double used by
// the auth integration suite. No hosted URL, account, or database is involved.
const fixture = await startSupabaseFixture();
const origin = 'http://localhost:3005';
const admin = {
  email: 'e2e-admin@example.invalid',
  passwordHash: await hashPassword(randomBytes(24).toString('hex')),
  secret: randomBytes(32).toString('hex'),
};
const child = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'dev', '--webpack', '--port', '3005'], {
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: fixture.url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-key',
    NEXT_PUBLIC_APP_URL: origin,
    ADMIN_EMAIL: admin.email,
    ADMIN_PASSWORD_HASH: admin.passwordHash,
    ADMIN_SESSION_SECRET: admin.secret,
  },
  stdio: 'inherit',
  windowsHide: true,
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  if (child.exitCode === null) child.kill();
  await fixture.close();
}
process.once('SIGINT', () => { void stop(); });
process.once('SIGTERM', () => { void stop(); });
child.once('error', async error => {
  console.error('Could not start the isolated E2E server:', error.message);
  await stop();
  process.exitCode = 1;
});
child.once('exit', async code => {
  await stop();
  process.exitCode = code ?? 1;
});
