import assert from 'node:assert/strict';
import nextEnv from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { readFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium, expect as baseExpect } from '@playwright/test';
import {
  ADMIN_COOKIE,
  issuePasswordSession,
} from '../../src/lib/auth/password.mjs';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const { accounts } = JSON.parse(
  await readFile('test-results/learning/accounts-private.json', 'utf8'),
);
const content = JSON.parse(
  await readFile('test-results/learning/content-ids.json', 'utf8'),
);
const origin = 'http://localhost:3001',
  expect = baseExpect.configure({ timeout: 30000 });
const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  ),
  anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
const adminCookie = `${ADMIN_COOKIE}=${issuePasswordSession({ email: process.env.ADMIN_EMAIL, passwordHash: process.env.ADMIN_PASSWORD_HASH, secret: process.env.ADMIN_SESSION_SECRET })}`;
const name = `sb-${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]}-auth-token`,
  encoded =
    'base64-' +
    Buffer.from(JSON.stringify(accounts.paid.session)).toString('base64url');
const paidCookies =
  encoded.length < 3800
    ? [{ name, value: encoded, url: origin }]
    : Array.from({ length: Math.ceil(encoded.length / 3800) }, (_, i) => ({
        name: `${name}.${i}`,
        value: encoded.slice(i * 3800, (i + 1) * 3800),
        url: origin,
      }));
const paidCookie = paidCookies.map((c) => `${c.name}=${c.value}`).join('; ');
const child = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--port', '3001'],
  {
    env: {
      ...process.env,
      LOCKDIN_MODEL_FIXTURE: 'enabled',
      GEMINI_API_KEY: 'test-model-fixture-key',
      NODE_OPTIONS: `--import=${pathToFileURL(resolve('tests/learning/model-fixture.mjs')).href}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  },
);
let log = '',
  browser;
child.stdout.on('data', (d) => (log += d.toString()));
child.stderr.on('data', (d) => (log += d.toString()));
async function post(path, payload = {}, method = 'POST') {
  const r = await fetch(origin + path, {
    method,
    headers: {
      cookie: adminCookie,
      Origin: origin,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return { status: r.status, data: await r.json() };
}
async function worker(expected) {
  const r = spawnSync(
    resolve('.venv-worker/Scripts/python.exe'),
    ['worker/run.py', '--once'],
    {
      env: { ...process.env, WORKER_APP_URL: origin },
      windowsHide: true,
      encoding: 'utf8',
      timeout: 600000,
    },
  );
  assert.equal(r.status, expected, 'Worker completion state');
}
try {
  for (let i = 0; !log.includes('Ready'); i++) {
    if (child.exitCode !== null || i > 240)
      throw new Error('Server startup failed');
    await delay(250);
  }
  assert.equal(
    (
      await post(
        '/api/admin/users/' + accounts.paid.id,
        { status: 'approved' },
        'PATCH',
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await post('/api/admin/learning/entitlements', {
        student_id: accounts.paid.id,
        starts_at: new Date(Date.now() - 3600000).toISOString(),
        expires_at: new Date(Date.now() + 86400000).toISOString(),
        revoked_at: null,
      })
    ).status,
    200,
  );
  const premium = content.resources[1],
    old = (
      await db
        .from('resources')
        .select('active_version_id')
        .eq('id', premium)
        .single()
    ).data.active_version_id;
  const bad = Buffer.from('This is deliberately not a PDF.');
  const ticket = await post(`/api/admin/resources/${premium}/upload`, {
    fileName: 'invalid.pdf',
    fileSize: bad.length,
  });
  assert.equal(ticket.status, 200);
  assert.equal(
    Boolean(
      (
        await anon.storage
          .from('learning-originals')
          .uploadToSignedUrl(ticket.data.path, ticket.data.token, bad, {
            contentType: 'application/pdf',
          })
      ).error,
    ),
    false,
  );
  assert.equal(
    (
      await post(`/api/admin/resources/${premium}/complete-upload`, {
        versionId: ticket.data.versionId,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await db
        .from('resources')
        .select('active_version_id')
        .eq('id', premium)
        .single()
    ).data.active_version_id,
    old,
    'Queued replacement must not replace working previews',
  );
  await worker(1);
  const failed = await db
    .from('resource_jobs')
    .select('status,lease_token')
    .eq('version_id', ticket.data.versionId)
    .single();
  assert.equal(failed.data.status, 'failed');
  assert.equal(
    (
      await post(`/api/admin/resources/${premium}/retry`, {
        versionId: ticket.data.versionId,
      })
    ).status,
    200,
  );
  await worker(1);
  const good = await readFile('test-results/learning-fixtures/accounting.pdf'),
    next = await post(`/api/admin/resources/${premium}/upload`, {
      fileName: 'accounting.pdf',
      fileSize: good.length,
    });
  assert.equal(next.status, 200);
  await anon.storage
    .from('learning-originals')
    .uploadToSignedUrl(next.data.path, next.data.token, good, {
      contentType: 'application/pdf',
    });
  assert.equal(
    (
      await post(`/api/admin/resources/${premium}/complete-upload`, {
        versionId: next.data.versionId,
      })
    ).status,
    200,
  );
  await worker(0);
  assert.equal(
    (
      await db
        .from('resources')
        .select('active_version_id')
        .eq('id', premium)
        .single()
    ).data.active_version_id,
    next.data.versionId,
  );
  const oldPage = await fetch(
    `${origin}/api/student/resources/${premium}/pages/1?version=${old}`,
    { headers: { cookie: paidCookie } },
  );
  assert.equal(
    oldPage.status,
    409,
    'Old versions are not silently substituted',
  );
  assert.equal(
    (
      await fetch(origin + '/api/internal/resource-jobs/claim', {
        method: 'POST',
        body: '{}',
      })
    ).status,
    401,
  );
  const cloned = await post('/api/admin/learning/syllabi', {
    id: content.syllabi[0],
    action: 'clone',
  });
  assert.equal(cloned.status, 200);
  assert.equal(
    (
      await post(
        '/api/admin/learning/syllabi',
        { id: cloned.data.id, instructions: 'Reviewed revised scope' },
        'PATCH',
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await post('/api/admin/learning/syllabi', {
        id: cloned.data.id,
        action: 'publish',
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await db
        .from('syllabus_revisions')
        .select('status')
        .eq('id', content.syllabi[0])
        .single()
    ).data.status,
    'archived',
  );
  const end = await post('/api/admin/learning/syllabi', {
    subject_id: content.subject.id,
    exam_type: 'end_sem',
    title: 'End-sem topic subset',
  });
  assert.equal(end.status, 200);
  await post('/api/admin/learning/syllabus-items', {
    syllabus_id: end.data.record.id,
    topic_id: content.topics[1],
    included: true,
    sort_order: 1,
  });
  assert.equal(
    (
      await post('/api/admin/learning/syllabi', {
        id: end.data.record.id,
        action: 'publish',
      })
    ).status,
    200,
  );
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const admin = await browser.newContext({
    viewport: { width: 1280, height: 850 },
  });
  admin.setDefaultNavigationTimeout(120000);
  const [cookieName, cookieValue] = adminCookie.split('=');
  await admin.addCookies([
    { name: cookieName, value: cookieValue, url: origin },
  ]);
  const page = await admin.newPage();
  await page.goto(origin + '/admin/users');
  await page
    .getByRole('combobox', { name: 'Subscription student' })
    .selectOption(accounts.other.id);
  await page
    .getByRole('textbox', { name: 'Subscription note' })
    .fill('Browser grant verified');
  await page.getByRole('button', { name: 'Grant / renew access' }).click();
  await expect
    .poll(
      async () =>
        (
          await db
            .from('subscription_entitlements')
            .select('note')
            .eq('student_id', accounts.other.id)
            .single()
        ).data?.note,
    )
    .toBe('Browser grant verified');
  await page.getByRole('button', { name: 'Revoke subscription' }).click();
  await expect
    .poll(async () =>
      Boolean(
        (
          await db
            .from('subscription_entitlements')
            .select('revoked_at')
            .eq('student_id', accounts.other.id)
            .single()
        ).data?.revoked_at,
      ),
    )
    .toBe(true);
  const paid = await browser.newContext({
    viewport: { width: 1280, height: 850 },
  });
  paid.setDefaultNavigationTimeout(120000);
  await paid.addCookies(paidCookies);
  const viewer = await paid.newPage();
  await viewer.goto(
    origin +
      `/subjects/${content.subject.slug}/chapters/${content.chapters[0]}`,
  );
  await viewer
    .getByRole('button', { name: 'Preview PDF', exact: true })
    .click();
  await expect(viewer.getByRole('img', { name: /Page 1/ })).toBeVisible();
  await viewer.getByRole('button', { name: 'Fullscreen reading' }).click();
  await expect
    .poll(() => viewer.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(true);
  await viewer.getByRole('button', { name: 'Exit fullscreen' }).click();
  await viewer.getByRole('button', { name: 'Close document preview' }).click();
  console.log(
    'PASS: failed replacement preserves active content, retries are real, new versions activate atomically, stale pages reject, syllabus revisions/end-sem coverage publish, subscription UI grants/revokes, and fullscreen works.',
  );
} catch (error) {
  const page = browser?.contexts().at(-1)?.pages().at(-1);
  if (page) {
    await page
      .screenshot({ path: 'test-results/learning/edge-failure.png' })
      .catch(() => {});
    console.error(
      'Viewer alerts:',
      await page.getByRole('alert').allTextContents(),
    );
  }
  console.error(
    error instanceof Error ? error.message : 'Follow-up verification failed',
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (process.platform === 'win32')
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  else child.kill('SIGTERM');
}
