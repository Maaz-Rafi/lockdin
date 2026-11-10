// Read-only checks. Existing local server credentials stay in memory and are never printed.
import assert from 'node:assert/strict';
import nextEnv from '@next/env';
import { chromium, expect } from '@playwright/test';
import { ADMIN_COOKIE, issuePasswordSession } from '../../src/lib/auth/password.mjs';

nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const origin = 'https://lockdin-iota.vercel.app';
const config = { email: process.env.ADMIN_EMAIL, passwordHash: process.env.ADMIN_PASSWORD_HASH, secret: process.env.ADMIN_SESSION_SECRET };
const token = issuePasswordSession(config);
const privateValues = ['SUPABASE_SERVICE_ROLE_KEY', 'ADMIN_PASSWORD_HASH', 'ADMIN_SESSION_SECRET', 'GEMINI_API_KEY', 'LEARNING_WORKER_TOKEN_HASH'].map(k => process.env[k]).filter(Boolean);
const headers = { cookie: `${ADMIN_COOKIE}=${token}` };
async function request(path, options = {}) {
  stage = path;
  const response = await fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(30000), ...options });
  stage = `${path} (HTTP ${response.status})`;
  const text = await response.text();
  assert.ok(!privateValues.some(value => text.includes(value)), 'Response must not contain server credentials');
  assert.ok(!text.includes('http://localhost:3001'), 'Production response must not redirect visitors to localhost');
  return { response, text };
}
let browser;
let stage = 'initial checks';
try {
  for (const path of ['/api/admin/learning', '/api/admin/learning/entitlements', '/api/student/learning', '/api/student/entitlement', '/api/student/resources/res-1/manifest']) {
    assert.equal((await request(path)).response.status, 401, path);
  }
  for (const path of ['/api/study-companion/chat', '/api/study-companion/studio', '/api/internal/resource-jobs/claim']) {
    assert.equal((await request(path, { method: 'POST', headers: { 'Content-Type': 'application/json', origin }, body: '{}' })).response.status, 401, path);
  }
  for (const path of ['/dashboard', '/subjects', '/vault', '/study-companion']) {
    const { response } = await request(path);
    assert.equal(response.status, 307, path);
    assert.ok(new URL(response.headers.get('location'), origin).href.startsWith(origin + '/login'));
  }
  const cancelled = await request('/auth/callback?error=access_denied&next=http://localhost:3001/admin');
  assert.equal(cancelled.response.status, 307);
  assert.equal(new URL(cancelled.response.headers.get('location'), origin).origin, origin);
  assert.ok(!cancelled.response.headers.get('location').includes('localhost'));
  const provider = await request('/api/auth/student/google', { method: 'POST', headers: { origin } });
  assert.ok([200, 503].includes(provider.response.status));
  if (provider.response.status === 200) {
    const url = new URL(JSON.parse(provider.text).url);
    assert.equal(new URL(url.searchParams.get('redirect_to')).origin, origin);
  }
  const exam = JSON.parse((await request('/api/exams/featured')).text).event;
  assert.equal(exam.start_date, '2026-12-07');
  assert.equal(exam.start_time, null);
  assert.equal(exam.timezone, 'Asia/Kolkata');
  const admin = await request('/api/admin/learning', { headers });
  assert.equal(admin.response.status, 200);
  assert.match(admin.response.headers.get('cache-control'), /private.*no-store/);
  const data = JSON.parse(admin.text);
  assert.equal(data.subjects.length, 5);
  assert.ok(Array.isArray(data.resource_jobs));
  assert.ok(Array.isArray(data.ai_config));
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext();
  await context.addCookies([{ name: ADMIN_COOKIE, value: token, url: origin, secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.name));
  for (const [path, heading] of [['/admin/subjects','Subjects'],['/admin/resources','Resources & processing'],['/admin/syllabus','Syllabus revisions'],['/admin/exams','Exam calendar & countdown'],['/admin/users','Student Approvals']]) {
    stage = path;
    await page.goto(origin + path);
    await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
  }
  assert.deepEqual(errors, []);
  console.log('PASS: hosted admin screens, private configuration, anonymous access guards, production redirects, database curriculum, and shared date-only examination.');
} catch {
  console.error(`Production smoke check failed at ${stage}. No credentials or session cookies were printed.`);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
