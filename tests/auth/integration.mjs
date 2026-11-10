// Isolated Supabase fixture and temporary server credentials; no real accounts or .env files are changed.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect as baseExpect } from '@playwright/test';
import { ADMIN_COOKIE, hashPassword, issuePasswordSession, SESSION_SECONDS } from '../../src/lib/auth/password.mjs';
import { startSupabaseFixture } from './supabase-fixture.mjs';
import { runXpBrowser } from '../xp/browser.mjs';
import { runWorkspaceBrowser } from '../study/workspace.mjs';
const expect = baseExpect.configure({ timeout: 60000 });

const origin = 'http://localhost:3001';
const fixture = await startSupabaseFixture();
const password = randomBytes(24).toString('hex');
const config = { email: 'maazrafi111@gmail.com', passwordHash: await hashPassword(password), secret: randomBytes(48).toString('hex') };
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--port', '3001'], {
  env: { ...process.env, ADMIN_EMAIL: config.email, ADMIN_PASSWORD_HASH: config.passwordHash, ADMIN_SESSION_SECRET: config.secret, NEXT_PUBLIC_SUPABASE_URL: fixture.url, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-anon-key', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-key', NEXT_PUBLIC_STUDENT_DEMO: 'true' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = '';
child.stdout.on('data', data => { log += data.toString(); });
child.stderr.on('data', data => { log += data.toString(); });
let browser;
const request = (path, options = {}) => fetch(origin + path, { redirect: 'manual', ...options });
const json = value => ({ method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
try {
  for (let attempt = 0; ; attempt++) {
    if (child.exitCode !== null) throw new Error('Test server exited: ' + log);
    if (log.includes('Ready')) break;
    if (attempt >= 120) throw new Error('Server startup timeout: ' + log);
    await delay(250);
  }
  if (process.argv.includes('--workspace-only')) {
    fixture.profiles.get(fixture.studentId).status = 'approved';
    const session = fixture.session(fixture.studentId);
    const value = `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
    await request('/study-companion', { headers: { cookie: `sb-127-auth-token=${value}` } });
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext();
    context.setDefaultNavigationTimeout(60000);
    await context.addCookies([{ name: 'sb-127-auth-token', value, url: origin }]);
    await runWorkspaceBrowser({ browser, context, origin });
  } else {
  for (const path of ['/admin', '/admin/users', '/admin/file.json', '/dashboard', '/quiz', '/subjects/accounting', '/profile']) assert.equal((await request(path)).status, 307, path);
  for (const path of ['/api/admin/questions/generate', '/api/admin/users', '/api/student/session']) assert.equal((await request(path)).status, 401, path);
  assert.equal(fixture.state.privilegedRequests, 0, 'Anonymous requests must never use privileged credentials');
  assert.equal((await request('/api/auth/admin/password', { method: 'POST' })).status, 403);
  assert.equal((await request('/api/auth/admin/password', json({ password: 'incorrect' }))).status, 401);
  let response = await request('/api/auth/admin/password', json({ password }));
  assert.equal(response.status, 200);
  const setCookie = response.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/i); assert.match(setCookie, /SameSite=lax/i); assert.match(setCookie, /Max-Age=28800/i);
  const cookie = setCookie.split(';')[0];
  assert.equal((await request('/admin', { headers: { cookie } })).status, 200);
  // Compile authenticated routes before creating browser contexts; dev Fast Refresh can
  // otherwise interrupt an in-flight navigation when a route is compiled for the first time.
  fixture.profiles.get(fixture.studentId).status = 'approved';
  const warmSession = fixture.session(fixture.studentId);
  const warmCookie = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(warmSession)).toString('base64url')}`;
  for (const path of ['/dashboard', '/profile', '/settings', '/quiz', ...(process.argv.includes('--workspace') ? ['/study-companion'] : [])]) {
    assert.equal((await request(path, { headers: { cookie: warmCookie } })).status, 200, path);
  }
  assert.equal((await request('/admin/users', { headers: { cookie } })).status, 200);
  await request(`/api/admin/users/${fixture.secondId}`, { ...json({ status: 'pending' }), method: 'PATCH', headers: { ...json({}).headers, cookie } });
  await request('/api/student/profile', { ...json({ nickname: 'Learner One', is_public: false }), method: 'PATCH', headers: { ...json({}).headers, cookie: warmCookie } });
  await request('/api/auth/student/google', { method: 'POST', headers: { origin } });
  await request('/api/auth/admin/google', { method: 'POST', headers: { origin } });
  await request('/auth/callback?error=access_denied');
  await request('/api/auth/logout', { method: 'POST', headers: { origin } });
  await request('/api/auth/admin/logout', { method: 'POST', headers: { origin } });
  for (const path of ['/api/student/learning','/api/student/study-notes']) await request(path,{headers:{cookie:warmCookie}});
  await request('/api/admin/learning/entitlements',{headers:{cookie}});
  await request('/api/exams/featured');
  fixture.profiles.get(fixture.studentId).status = 'pending';
  const users = await request('/api/admin/users', { headers: { cookie } });
  assert.equal(users.status, 200); assert.equal((await users.json()).users.length, 3);
  fixture.state.lookupUnavailable = true;
  const backendFailure = await request('/api/admin/users', { headers: { cookie } });
  assert.equal(backendFailure.status, 503);
  assert.equal((await backendFailure.text()).includes('fixture-service-key'), false, 'Privileged backend errors must be sanitized');
  fixture.state.lookupUnavailable = false;
  for (const token of ['forged', issuePasswordSession(config, Date.now() - SESSION_SECONDS * 1000 - 1000)]) assert.equal((await request('/admin', { headers: { cookie: `${ADMIN_COOKIE}=${token}` } })).status, 307);
  assert.equal((await request(`/api/admin/users/${fixture.studentId}`, { ...json({ status: 'approved' }), method: 'PATCH' })).status, 401);

  for (const path of ['/login', '/admin-login', '/access-pending']) await request(path);
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const studentContext = await browser.newContext();
  studentContext.setDefaultNavigationTimeout(120000);
  const page = await studentContext.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + '/login');
  assert.equal(await page.getByRole('button', { name: 'Demo Student' }).count(), 0);
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.waitForURL(origin + '/access-pending');
  await expect(page.getByText('Signed in as learner-one@example.com')).toBeVisible();
  assert.equal((await studentContext.request.get(origin + '/api/student/session')).status(), 403);
  const privilegedBeforeAttack = fixture.state.privilegedRequests;
  const deniedList = await studentContext.request.get(origin + '/api/admin/users');
  assert.equal(deniedList.status(), 403);
  assert.equal((await deniedList.text()).includes('fixture-service-key'), false);
  assert.equal((await studentContext.request.patch(origin + `/api/admin/users/${fixture.studentId}`, { headers: { origin }, data: { status: 'approved' } })).status(), 403);
  assert.equal(fixture.state.privilegedRequests, privilegedBeforeAttack, 'Student requests must never use privileged credentials');

  const adminContext = await browser.newContext();
  adminContext.setDefaultNavigationTimeout(120000);
  const admin = await adminContext.newPage();
  await admin.goto(origin + '/admin-login');
  await admin.getByLabel('Admin password', { exact: true }).fill(password);
  await admin.getByRole('button', { name: 'Unlock admin panel' }).click();
  await admin.waitForURL(origin + '/admin');
  await admin.goto(origin + '/admin/users');
  const row = admin.getByRole('row').filter({ hasText: 'learner-one@example.com' });
  await row.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(row.getByRole('button', { name: 'Revoke approval' })).toBeVisible();
  assert.equal(fixture.profiles.get(fixture.studentId).status, 'approved');
  await page.getByRole('button', { name: 'Check approval status' }).click();
  await page.waitForURL(origin + '/dashboard');
  await expect(page.getByTestId('navbar-total-xp')).toHaveText('0');
  await page.goto(origin + '/profile');
  await expect(page.getByRole('heading', { name: 'Learner One', exact: true })).toBeVisible();
  await expect(page.getByTestId('profile-total-xp')).toHaveText('0');
  await page.goto(origin + '/settings');
  await expect(page.locator('#student-email')).toHaveValue('learner-one@example.com');
  await page.locator('#student-nickname').fill('New Nickname');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Settings updated successfully!')).toBeVisible();
  assert.equal(fixture.profiles.get(fixture.studentId).nickname, 'New Nickname');
  response = await studentContext.request.patch(origin + '/api/student/profile', { headers: { origin }, data: { nickname: 'bad', is_public: false, status: 'approved' } });
  assert.equal(response.status(), 400);

  // Expired sessions must refresh even on the public login page, without losing rotated cookies.
  const expiredSession = fixture.session(fixture.studentId, -120);
  await studentContext.addCookies([{ name: 'sb-127-auth-token', value: `base64-${Buffer.from(JSON.stringify(expiredSession)).toString('base64url')}`, url: origin }]);
  const refreshesBefore = fixture.state.refreshes;
  await page.goto(origin + '/login');
  await page.waitForURL(origin + '/dashboard');
  assert.ok(fixture.state.refreshes > refreshesBefore);

  const authCookies = await studentContext.cookies();
  if (process.argv.includes('--xp')) await runXpBrowser({ origin, studentId: fixture.studentId, cookies: authCookies });
  if (process.argv.includes('--workspace')) await runWorkspaceBrowser({ browser, context: studentContext, origin });

  await row.getByRole('button', { name: 'Revoke approval' }).click();
  await expect(row.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
  assert.equal((await studentContext.request.get(origin + '/api/student/session')).status(), 403);
  await page.goto(origin + '/dashboard');
  await page.waitForURL(origin + '/access-pending');
  for (const status of ['suspended', 'banned']) {
    fixture.profiles.get(fixture.studentId).status = status;
    assert.equal((await studentContext.request.get(origin + '/api/student/session')).status(), 403);
  }
  fixture.profiles.get(fixture.studentId).status = 'approved';
  fixture.state.lookupUnavailable = true;
  assert.equal((await studentContext.request.get(origin + '/api/student/session')).status(), 503);
  fixture.state.lookupUnavailable = false;
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(origin + '/login');
  assert.equal((await studentContext.request.get(origin + '/api/student/session')).status(), 401);

  fixture.state.nextIdentity = fixture.secondId;
  fixture.profiles.get(fixture.secondId).status = 'approved';
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.waitForURL(origin + '/dashboard');
  await page.goto(origin + '/profile');
  await expect(page.getByRole('heading', { name: 'Learner Two', exact: true })).toBeVisible();
  await expect(page.getByTestId('profile-total-xp')).toHaveText('0');

  const unauthorized = await browser.newPage();
  unauthorized.setDefaultNavigationTimeout(120000);
  await unauthorized.goto(origin + '/admin-login');
  await unauthorized.getByRole('button', { name: 'Continue with Google' }).click();
  await unauthorized.waitForURL(/admin-login\?error=forbidden/);
  await expect(unauthorized.getByRole('alert').filter({ hasText: 'does not have admin access' })).toBeVisible();
  fixture.state.nextIdentity = fixture.ownerId;
  await unauthorized.getByRole('button', { name: 'Continue with Google' }).click();
  await unauthorized.waitForURL(origin + '/admin');
  await unauthorized.getByRole('button', { name: 'Sign out' }).click();
  await unauthorized.waitForURL(origin + '/admin-login');

  for (const path of ['/auth/callback?error=access_denied', '/auth/callback?code=invalid&next=https://evil.example']) {
    response = await request(path); assert.equal(response.status, 307);
    assert.ok(response.headers.get('location').startsWith(origin + '/'));
    assert.ok(!response.headers.get('location').includes('evil.example'));
  }
  fixture.state.googleEnabled = false;
  await unauthorized.reload();
  await expect(unauthorized.getByRole('button', { name: 'Continue with Google' })).toBeDisabled();
  assert.equal((await request('/api/auth/student/google', { method: 'POST', headers: { origin } })).status, 503);
  assert.equal((await request('/api/auth/admin/logout', { method: 'POST' })).status, 403);
  for (let attempt = 0; attempt < 5; attempt++) assert.equal((await request('/api/auth/admin/password', json({ password: 'wrong' }))).status, 401);
  assert.equal((await request('/api/auth/admin/password', json({ password }))).status, 429);
  assert.deepEqual(errors, []);
  assert.equal(log.includes('fixture-service-key'), false, 'Server console output must not include privileged credentials');
  console.log('PASS: admin password/Google login, student OAuth to pending to approval to revocation, real identity/settings, account isolation, API guards, status denial, provider failures, callback safety, expiry/tampering, logout, and throttling.');
  }
} catch (error) {
  console.error(error); console.error(log.slice(-6000)); process.exitCode = 1;
} finally {
  await browser?.close();
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
  await fixture.close();
}
