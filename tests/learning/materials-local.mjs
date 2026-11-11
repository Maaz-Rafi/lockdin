// Real app, Storage, Auth and PostgreSQL. The target is limited to the disposable local Supabase stack.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect as baseExpect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import {
  ADMIN_COOKIE,
  hashPassword,
  issuePasswordSession,
} from '../../src/lib/auth/password.mjs';

const settings = JSON.parse(
  (
    await readFile('test-results/chapter-supabase/status.private.json', 'utf8')
  ).replace(/^\uFEFF/, ''),
);
const url = settings.API_URL;
assert.equal(new URL(url).origin, 'http://127.0.0.1:55481');
const key = settings.SERVICE_ROLE_KEY;
const publicKey = settings.ANON_KEY;
assert.ok(key && publicKey, 'Local Supabase credentials unavailable');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const db = createClient(url, key, options);
const anon = createClient(url, publicKey, options);
const origin = 'http://localhost:3017';
const expect = baseExpect.configure({ timeout: 30000 });
const run = randomUUID().slice(0, 8);
const sessionConfig = {
  email: 'materials-owner@example.invalid',
  passwordHash: await hashPassword(randomBytes(24).toString('hex')),
  secret: randomBytes(48).toString('hex'),
};
const adminCookie = `${ADMIN_COOKIE}=${issuePasswordSession(sessionConfig)}`;
const workerToken = randomBytes(32).toString('hex');
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: publicKey,
  SUPABASE_SERVICE_ROLE_KEY: key,
  NEXT_PUBLIC_APP_URL: origin,
  ADMIN_EMAIL: sessionConfig.email,
  ADMIN_PASSWORD_HASH: sessionConfig.passwordHash,
  ADMIN_SESSION_SECRET: sessionConfig.secret,
  LEARNING_WORKER_TOKEN_HASH: createHash('sha256')
    .update(workerToken)
    .digest('hex'),
  GEMINI_API_KEY: 'synthetic-local-only',
  LOCKDIN_MODEL_FIXTURE: 'enabled',
  NODE_OPTIONS: `--import ${pathToFileURL(resolve('tests/learning/model-fixture.mjs')).href}`,
};
const ok = ({ data, error }) => {
  if (error)
    throw new Error(
      `Local database operation failed (${error.code || error.status || 'unknown'})`,
    );
  return data;
};
const fixture = (name) => resolve('test-results/learning-fixtures', name);
let child;
let browser;
let log = '';

async function call(path, { method = 'GET', cookie = adminCookie, body } = {}) {
  const response = await fetch(origin + path, {
    method,
    redirect: 'manual',
    headers: { cookie, origin, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(90000),
  });
  return response;
}
async function json(path, options, expected = 200) {
  const response = await call(path, options);
  const data = await response.json();
  assert.equal(
    response.status,
    expected,
    `${path} HTTP ${response.status} ${data.error || ''}`,
  );
  return data;
}
const manage = (method, body, expected) =>
  json('/api/admin/resources/materials', { method, body }, expected);
const collection = (entity, method, body) =>
  json('/api/admin/learning/' + entity, { method, body });
const resource = async (id) =>
  ok(await db.from('resources').select('*').eq('id', id).single());
const version = async (id) =>
  ok(await db.from('resource_versions').select('*').eq('id', id).single());
await mkdir('test-results/material-library', { recursive: true });

async function student(paid) {
  const email = `chapter-test-${run}-${paid ? 'paid' : 'free'}@example.invalid`;
  const { user } = ok(
    await db.auth.admin.createUser({ email, email_confirm: true }),
  );
  assert.match(user.id, /^[0-9a-f-]{36}$/);
  const sql = `insert into auth.identities(id,provider_id,user_id,identity_data,provider,created_at,updated_at)
    values(gen_random_uuid(),'${user.id}','${user.id}',jsonb_build_object('sub','${user.id}','email','${email}','email_verified',true),'google',now(),now());`;
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_chapter-supabase',
      'psql',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      input: sql,
      stdio: ['pipe', 'ignore', 'pipe'],
      timeout: 15000,
    },
  );
  ok(
    await db.from('profiles').update({ status: 'approved' }).eq('id', user.id),
  );
  if (paid)
    ok(
      await db.from('subscription_entitlements').insert({
        student_id: user.id,
        starts_at: new Date(Date.now() - 60000).toISOString(),
        expires_at: new Date(Date.now() + 7200000).toISOString(),
        granted_by: 'isolated test',
      }),
    );
  const { properties } = ok(
    await db.auth.admin.generateLink({ type: 'magiclink', email }),
  );
  const { session } = ok(
    await anon.auth.verifyOtp({
      type: 'magiclink',
      token_hash: properties.hashed_token,
    }),
  );
  const encoded =
    'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
  const name = 'sb-127-auth-token';
  const segments = encoded.match(/.{1,3000}/g);
  const cookies = segments.map((value, i) => ({
    name: segments.length === 1 ? name : `${name}.${i}`,
    value,
    url: origin,
  }));
  return {
    cookies,
    cookie: cookies.map((item) => `${item.name}=${item.value}`).join('; '),
    session,
  };
}

async function processOne(success = true) {
  const { execFile } = await import('node:child_process');
  const code = await new Promise((done) => {
    execFile(
      resolve('.venv-worker/Scripts/python.exe'),
      ['worker/run.py', '--once'],
      {
        env: {
          ...process.env,
          WORKER_APP_URL: origin,
          WORKER_TOKEN: workerToken,
        },
        timeout: 240000,
        windowsHide: true,
      },
      (error) => done(error ? error.code : 0),
    );
  });
  assert.equal(code, success ? 0 : 1, 'Worker outcome');
}

try {
  if (process.argv.includes('--build')) {
    const build = spawnSync(
      process.execPath,
      ['node_modules/next/dist/bin/next', 'build', '--webpack'],
      { env, stdio: 'inherit', windowsHide: true },
    );
    assert.equal(build.status, 0, 'Isolated production build failed');
  }
  child = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '-p', '3017'],
    { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
  );
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => {
      log = (log + chunk).slice(-4000);
    });
  for (let i = 0; !log.includes('Ready'); i++) {
    if (i > 120 || child.exitCode !== null)
      throw new Error('Local application did not start.');
    await delay(250);
  }
  const subject = ok(
    await db.from('subjects').select('*').eq('slug', 'accounting').single(),
  );
  if (process.argv.includes('--delete-check')) {
    const draft = (
      await collection('resources', 'POST', {
        subject_id: subject.id,
        title: 'Disposable metadata ' + run,
        category: 'teacher',
        file_kind: 'pdf',
        status: 'draft',
      })
    ).record;
    const stored = ok(
      await db
        .from('resources')
        .select('id')
        .eq('status', 'draft')
        .not('active_version_id', 'is', null)
        .limit(1)
        .single(),
    );
    await json(
      '/api/admin/learning/resources',
      { method: 'DELETE', body: { id: draft.id } },
      400,
    );
    await json(
      '/api/admin/learning/resources',
      { method: 'DELETE', body: { id: stored.id, confirmed: true } },
      409,
    );
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const admin = await browser.newContext();
    await admin.addCookies([
      { name: ADMIN_COOKIE, value: adminCookie.split('=')[1], url: origin },
    ]);
    const page = await admin.newPage();
    await page.goto(origin + '/admin/resources');
    const card = page
      .locator('article')
      .filter({ has: page.getByRole('heading', { name: draft.title }) });
    page.once('dialog', (dialog) => dialog.accept());
    await card.getByRole('button', { name: 'Delete draft' }).click();
    await expect(card).toHaveCount(0);
    console.log(
      'PASS deletion requires confirmation and refuses drafts with stored files.',
    );
  } else {
    const units = ok(
      await db.from('units').select('unit_number').eq('subject_id', subject.id),
    );
    const firstNumber =
      Math.max(100, ...units.map((unit) => unit.unit_number)) + 1;
    const chapter = (
      await collection('chapters', 'POST', {
        subject_id: subject.id,
        name: 'Material library ' + run,
        unit_number: firstNumber,
        sort_order: 0,
        status: 'archived',
      })
    ).record;
    const empty = (
      await collection('chapters', 'POST', {
        subject_id: subject.id,
        name: 'Empty chapter ' + run,
        unit_number: firstNumber + 1,
        sort_order: 1,
        status: 'published',
      })
    ).record;
    const [free, paid] = await Promise.all([student(false), student(true)]);
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const admin = await browser.newContext({ acceptDownloads: true });
    await admin.addCookies([
      { name: ADMIN_COOKIE, value: adminCookie.split('=')[1], url: origin },
    ]);
    const page = await admin.newPage();
    page.setDefaultTimeout(60000);
    page.setDefaultNavigationTimeout(90000);
    await page.goto(origin + '/admin/subjects');
    await expect(
      page.getByRole('button', { name: 'Topics', exact: true }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Chapters', exact: true }).click();
    const chapterRow = page
      .locator('article')
      .filter({ has: page.getByRole('heading', { name: chapter.name }) });
    await chapterRow.getByRole('button', { name: 'Republish' }).click();
    await expect(chapterRow.getByText(/published/).first()).toBeVisible();
    const whole = ok(
      await db
        .from('topics')
        .select('*')
        .eq('unit_id', chapter.id)
        .eq('chapter_coverage', true)
        .single(),
    );
    const syllabus = (
      await collection('syllabi', 'POST', {
        subject_id: subject.id,
        title: 'Materials syllabus ' + run,
        exam_type: 'mid_sem',
      })
    ).record;
    await collection('syllabus-items', 'POST', {
      syllabus_id: syllabus.id,
      topic_id: whole.id,
      included: true,
    });
    await collection('syllabi', 'PATCH', {
      id: syllabus.id,
      action: 'publish',
    });
    console.log(
      'PASS archived chapter republished through UI and whole-chapter syllabus published.',
    );

    await page.goto(origin + '/admin/resources');
    await page.getByRole('button', { name: 'Add Chapter Materials' }).click();
    const add = page.getByRole('region', { name: 'Add Chapter Materials' });
    await add.getByLabel('Subject', { exact: true }).selectOption(subject.id);
    await add.getByLabel('Chapter', { exact: true }).selectOption(chapter.id);
    await add
      .getByLabel('Choose Professor’s Notes files')
      .setInputFiles([fixture('large.pdf'), fixture('accounting.pdf')]);
    await add
      .getByLabel('Choose Brief AI Notes files')
      .setInputFiles(fixture('anthropology.ppt'));
    await add
      .getByLabel('Choose Premium Handwritten Notes files')
      .setInputFiles(fixture('scan.png'));
    await add
      .getByLabel('Choose Short Written Notes files')
      .setInputFiles(fixture('anthropology.pptx'));
    await add.getByRole('button', { name: 'Save & Publish' }).click();
    await expect(add.getByText('Confirm publication permission.')).toHaveCount(
      5,
    );
    for (const checkbox of await add
      .getByLabel('I have permission to share this file on LOCKD.IN')
      .all())
      await checkbox.check();
    for (const name of await add.getByLabel('Professor or source name').all())
      await name.fill('Test professor');
    await add
      .getByLabel('I have permission to let students download this original')
      .first()
      .check();
    let interrupted = false;
    await page.route(
      '**/api/admin/resources/*/complete-upload',
      async (route) => {
        if (!interrupted) {
          interrupted = true;
          await route.fulfill({
            status: 503,
            json: { error: 'Synthetic interrupted confirmation.' },
          });
        } else await route.continue();
      },
    );
    await add.getByRole('button', { name: 'Save & Publish' }).click();
    await expect(
      add.getByText('Synthetic interrupted confirmation.'),
    ).toBeVisible();
    await add.getByRole('button', { name: 'Retry failed files' }).click();
    await expect(add.getByText('Queued for publication')).toHaveCount(5);
    const staged = ok(
      await db.from('resources').select('*').eq('unit_id', chapter.id),
    );
    assert.equal(staged.length, 5);
    assert.ok(
      staged.every(
        (item) => item.status === 'draft' && item.pending_version_id,
      ),
    );
    assert.equal(
      (
        await json('/api/student/learning', { cookie: free.cookie })
      ).resources.filter((item) => item.unit_id === chapter.id).length,
      0,
    );
    await add.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Add Chapter Materials' }).click();
    await add.getByLabel('Subject', { exact: true }).selectOption(subject.id);
    await add.getByLabel('Chapter', { exact: true }).selectOption(empty.id);
    await add
      .getByLabel('Choose Premium Handwritten Notes files')
      .setInputFiles(fixture('scan.jpeg'));
    await add.getByRole('button', { name: 'Save as Draft' }).click();
    await expect(
      add.getByText('Draft saved · queued for processing'),
    ).toBeVisible();
    console.log(
      'PASS mixed and single-category uploads, permission validation, offline queue, and partial retry without duplicates.',
    );

    for (let i = 0; i < 6; i++) await processOne();
    const uploaded = ok(
      await db.from('resources').select('*').eq('unit_id', chapter.id),
    );
    assert.ok(
      uploaded.every(
        (item) => item.status === 'published' && item.active_version_id,
      ),
    );
    const single = ok(
      await db.from('resources').select('*').eq('unit_id', empty.id).single(),
    );
    assert.equal(single.status, 'draft');
    assert.equal((await version(single.active_version_id)).status, 'ready');
    const professor = uploaded.find((item) => item.title === 'large');
    const otherProfessor = uploaded.find((item) => item.title === 'accounting');
    const premium = uploaded.find((item) => item.category === 'brief_ai');
    const resourceRoute = (item, action) =>
      `/api/student/resources/${item.id}/${action}`;
    const downloadable = await call(resourceRoute(professor, 'download'), {
      cookie: free.cookie,
    });
    assert.equal(downloadable.status, 200);
    assert.equal(downloadable.headers.get('location'), null);
    assert.match(
      downloadable.headers.get('cache-control'),
      /private, no-store/,
    );
    const bytes = Buffer.from(await downloadable.arrayBuffer());
    assert.ok(bytes.length > 4_500_000);
    assert.deepEqual(bytes, await readFile(fixture('large.pdf')));
    assert.equal(
      (
        await call(resourceRoute(otherProfessor, 'download'), {
          cookie: free.cookie,
        })
      ).status,
      403,
    );
    assert.equal(
      (await call(resourceRoute(premium, 'download'), { cookie: paid.cookie }))
        .status,
      403,
    );
    assert.equal(
      (await call(resourceRoute(professor, 'download'), { cookie: '' })).status,
      401,
    );
    assert.equal(
      (await call(resourceRoute(premium, 'manifest'), { cookie: free.cookie }))
        .status,
      403,
    );
    assert.ok(
      (await json(resourceRoute(premium, 'manifest'), { cookie: paid.cookie }))
        .protected,
    );
    const studentDb = createClient(url, publicKey, {
      ...options,
      global: {
        headers: { Authorization: `Bearer ${free.session.access_token}` },
      },
    });
    assert.ok(
      (
        await studentDb.storage
          .from('learning-originals')
          .download((await version(professor.active_version_id)).original_path)
      ).error,
    );
    console.log(
      'PASS actual conversion, private Storage denial, premium lock and watermark policy, and streamed original above 4.5 MB.',
    );

    const learner = await browser.newContext({
      viewport: { width: 1200, height: 900 },
    });
    await learner.addCookies(free.cookies);
    const subjectPage = await learner.newPage();
    await subjectPage.goto(origin + '/subjects/accounting', { timeout: 90000 });
    const accordion = subjectPage.getByRole('button', {
      name: new RegExp(chapter.name),
    });
    await accordion.click();
    await expect(
      subjectPage.getByRole('link', { name: 'Download large' }),
    ).toBeVisible();
    for (const [label, group] of [
      ['Professor’s Notes', 'Professor’s Notes'],
      ['Brief AI Notes', 'Brief AI Notes'],
      ['Premium Handwritten Notes', 'Premium Handwritten Notes'],
      ['Short Written Notes', 'Short Written Notes'],
    ]) {
      await subjectPage
        .getByRole('button', { name: label, exact: true })
        .click();
      await expect(
        subjectPage.getByRole('heading', { name: group, exact: true }),
      ).toBeVisible();
      await expect(subjectPage.getByRole('heading', { level: 3 })).toHaveCount(
        1,
      );
    }
    await subjectPage.getByRole('button', { name: 'All Notes' }).click();
    await expect(subjectPage.getByRole('heading', { level: 3 })).toHaveCount(4);
    await accordion.click();
    await expect(subjectPage.getByRole('heading', { level: 3 })).toHaveCount(0);
    await subjectPage
      .getByRole('button', { name: new RegExp(empty.name) })
      .click();
    await expect(subjectPage.getByText('No notes uploaded yet.')).toBeVisible();
    await subjectPage.setViewportSize({ width: 390, height: 844 });
    await accordion.click();
    assert.ok(
      await subjectPage.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await subjectPage.screenshot({
      path: 'test-results/material-library/mobile.png',
    });
    await json('/api/study-companion/chat', {
      method: 'POST',
      cookie: paid.cookie,
      body: {
        question: 'What is ethnography?',
        selectedResourceIds: [premium.id],
      },
    });
    await json(
      '/api/study-companion/chat',
      {
        method: 'POST',
        cookie: free.cookie,
        body: {
          question: 'What is ethnography?',
          selectedResourceIds: [premium.id],
        },
      },
      403,
    );
    console.log(
      'PASS five filters, chapter accordion and empty state on desktop/mobile, and indexed AI access with a model fixture.',
    );

    const oldVersion = professor.active_version_id;
    const invalid = Buffer.from('This is not a PDF.');
    const permission = {
      approved: true,
      attribution: 'Test professor',
      download: false,
    };
    const replace = async (fileName, contents) => {
      const ticket = await manage('POST', {
        resourceId: professor.id,
        versionId: randomUUID(),
        fileName,
        fileSize: contents.length,
        permission,
        publish: true,
      });
      ok(
        await anon.storage
          .from('learning-originals')
          .uploadToSignedUrl(ticket.path, ticket.token, contents, {
            contentType: ticket.mimeType,
          }),
      );
      await json(`/api/admin/resources/${professor.id}/complete-upload`, {
        method: 'POST',
        body: { versionId: ticket.versionId },
      });
      return ticket.versionId;
    };
    const badVersion = await replace('invalid.pdf', invalid);
    await processOne(false);
    assert.equal((await version(badVersion)).status, 'failed');
    assert.equal((await resource(professor.id)).active_version_id, oldVersion);
    await json(`/api/admin/resources/${professor.id}/retry`, {
      method: 'POST',
      body: { versionId: badVersion },
    });
    assert.equal((await version(badVersion)).status, 'queued');
    const replacement = await replace(
      'scan.pdf',
      await readFile(fixture('scan.pdf')),
    );
    await processOne();
    assert.equal((await resource(professor.id)).active_version_id, replacement);
    assert.equal(
      (
        await call(resourceRoute(professor, 'download'), {
          cookie: free.cookie,
        })
      ).status,
      403,
    );
    await manage('PATCH', {
      resourceId: professor.id,
      title: 'Renamed professor material',
      chapterId: empty.id,
      subjectId: subject.id,
      permission,
    });
    assert.equal((await resource(professor.id)).unit_id, empty.id);
    assert.equal(
      (await resource(professor.id)).title,
      'Renamed professor material',
    );
    await manage('PATCH', { resourceId: professor.id, status: 'archived' });
    assert.equal(
      (
        await call(resourceRoute(professor, 'manifest'), {
          cookie: free.cookie,
        })
      ).status,
      403,
    );
    assert.ok((await stat(fixture('large.pdf'))).size > 4_500_000);
    console.log(
      'PASS failed replacement preserves active file, retry, replacement rights revocation, edit, move, and archive.',
    );
  }
} catch (error) {
  console.error(error.message);
  console.error(
    log
      .replaceAll(key, '[redacted]')
      .replaceAll(workerToken, '[redacted]')
      .replaceAll(sessionConfig.secret, '[redacted]'),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (child?.pid)
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
}
