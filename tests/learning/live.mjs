// Full pipeline against explicitly created temporary accounts and self-generated test documents.
import assert from 'node:assert/strict';
import nextEnv from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect as baseExpect } from '@playwright/test';
import {
  ADMIN_COOKIE,
  issuePasswordSession,
} from '../../src/lib/auth/password.mjs';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const expect = baseExpect.configure({ timeout: 30000 });
const origin = 'http://localhost:3001';
const state = JSON.parse(
  await readFile('test-results/learning/accounts-private.json', 'utf8'),
);
const { accounts, run } = state;
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, debug: false } },
);
const anon = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const cookieName = `sb-${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
function sessionCookies(user) {
  const value =
    'base64-' + Buffer.from(JSON.stringify(user.session)).toString('base64url');
  return value.length < 3800
    ? [{ name: cookieName, value, url: origin }]
    : Array.from({ length: Math.ceil(value.length / 3800) }, (_, i) => ({
        name: `${cookieName}.${i}`,
        value: value.slice(i * 3800, (i + 1) * 3800),
        url: origin,
      }));
}
const cookies = Object.fromEntries(
  Object.entries(accounts).map(([kind, user]) => [
    kind,
    sessionCookies(user)
      .map((c) => `${c.name}=${c.value}`)
      .join('; '),
  ]),
);
cookies.admin = `${ADMIN_COOKIE}=${issuePasswordSession({ email: process.env.ADMIN_EMAIL, passwordHash: process.env.ADMIN_PASSWORD_HASH, secret: process.env.ADMIN_SESSION_SECRET })}`;
const request = (path, kind = '', options = {}) =>
  fetch(origin + path, {
    redirect: 'manual',
    ...options,
    headers: { ...(kind ? { cookie: cookies[kind] } : {}), ...options.headers },
  });
async function mutation(path, data, kind = 'admin', method = 'POST') {
  const r = await request(path, kind, {
    method,
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return { status: r.status, data: await r.json() };
}
const manage = (entity, data, method = 'POST') =>
  mutation('/api/admin/learning/' + entity, data, 'admin', method);
async function save(entity, data, method = 'POST') {
  const r = await manage(entity, data, method);
  assert.equal(r.status, 200, `Save ${entity}: ${r.data.error || ''}`);
  return r.data.record;
}
const content = {
  resources: [],
  subject: null,
  chapters: [],
  topics: [],
  syllabi: [],
  exams: [],
};
let browser,
  log = '',
  child;
await mkdir('test-results/learning', { recursive: true });
const checkpoint = async () =>
  writeFile('test-results/learning/content-ids.json', JSON.stringify(content));
async function processUpload(resource, file) {
  const bytes = await readFile('test-results/learning-fixtures/' + file);
  const ticket = await mutation(`/api/admin/resources/${resource.id}/upload`, {
    fileName: file,
    fileSize: bytes.length,
  });
  assert.equal(ticket.status, 200, 'Upload ticket');
  const { error } = await anon.storage
    .from('learning-originals')
    .uploadToSignedUrl(ticket.data.path, ticket.data.token, bytes, {
      contentType: file.endsWith('.pdf')
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
  assert.equal(Boolean(error), false, 'Scoped direct upload');
  assert.equal(
    (
      await mutation(`/api/admin/resources/${resource.id}/complete-upload`, {
        versionId: ticket.data.versionId,
      })
    ).status,
    200,
  );
  const worker = spawnSync(
    resolve('.venv-worker/Scripts/python.exe'),
    ['worker/run.py', '--once'],
    {
      encoding: 'utf8',
      timeout: 600000,
      env: { ...process.env, WORKER_APP_URL: origin },
      windowsHide: true,
    },
  );
  assert.equal(
    worker.status,
    0,
    'Worker pipeline must complete without printing document contents',
  );
  const { data: version } = await db
    .from('resource_versions')
    .select('*')
    .eq('id', ticket.data.versionId)
    .single();
  assert.equal(version.status, 'ready');
  assert.equal(version.page_count, 2);
  return { version, path: ticket.data.path };
}
try {
  // All test identities must be isolated, explicitly labelled, and initialised before running.
  for (const user of Object.values(accounts)) {
    assert.ok(user.email.startsWith(`learning-${run}-`));
    const { data, error } = await db.auth.getUser(user.session.access_token);
    assert.equal(Boolean(error), false, 'Test session valid');
    assert.ok(
      data.user.identities.some((i) => i.provider === 'google'),
      'Initialise the temporary Google identity fixture before running.',
    );
  }
  child = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--port', '3001'],
    {
      env: {
        ...process.env,
        NODE_OPTIONS: `--import=${pathToFileURL(resolve('tests/learning/model-fixture.mjs')).href}`,
        LOCKDIN_MODEL_FIXTURE: 'enabled',
        GEMINI_API_KEY: 'test-model-fixture-key',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  child.stdout.on('data', (value) => (log += value.toString()));
  child.stderr.on('data', (value) => (log += value.toString()));
  for (let i = 0; !log.includes('Ready'); i++) {
    if (child.exitCode !== null || i > 240)
      throw new Error('Test server did not start.');
    await delay(250);
  }
  assert.equal((await request('/api/student/learning')).status, 401);
  assert.equal(
    (await request('/api/study-companion/chat', '', { method: 'POST' })).status,
    401,
  );
  for (const kind of ['free', 'paid', 'other'])
    assert.equal(
      (
        await mutation(
          '/api/admin/users/' + accounts[kind].id,
          { status: 'approved' },
          'admin',
          'PATCH',
        )
      ).status,
      200,
    );
  await db
    .from('profiles')
    .update({ status: 'suspended' })
    .eq('id', accounts.suspended.id);
  assert.equal((await request('/api/student/learning', 'pending')).status, 403);
  assert.equal(
    (await request('/api/student/learning', 'suspended')).status,
    403,
  );
  assert.equal(
    (await manage('subjects', { name: 'Blocked' }, 'POST')).status,
    400,
  );
  assert.equal(
    (
      await mutation(
        '/api/admin/learning/subjects',
        { name: 'No rights' },
        'free',
      )
    ).status,
    403,
  );
  assert.equal((await request('/api/admin/learning', 'free')).status, 403);
  const badOrigin = await request('/api/admin/learning/subjects', 'admin', {
    method: 'POST',
    headers: {
      Origin: 'https://evil.invalid',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(badOrigin.status, 403);
  content.subject = await save('subjects', {
    name: `Temporary Anthropology ${run}`,
    code: `TEST-${run}`,
    slug: `learning-test-${run}`,
    semester: 1,
    status: 'published',
  });
  await checkpoint();
  const subjectId = content.subject.id;
  const chapter = await save('chapters', {
    subject_id: subjectId,
    name: 'Culture and Fieldwork',
    unit_number: 1,
    status: 'draft',
    sort_order: 20,
  });
  content.chapters.push(chapter.id);
  await checkpoint();
  let catalog = await (await request('/api/student/learning', 'free')).json();
  assert.ok(
    !catalog.chapters.some((c) => c.id === chapter.id),
    'Draft chapters hidden',
  );
  await save(
    'chapters',
    { id: chapter.id, status: 'published', sort_order: 1 },
    'PATCH',
  );
  for (const [i, name] of [
    'Cultural practices',
    'Observation methods',
  ].entries()) {
    const topic = await save('topics', {
      unit_id: chapter.id,
      name,
      status: 'published',
      sort_order: i,
    });
    content.topics.push(topic.id);
    await checkpoint();
  }
  const teacher = await save('resources', {
    subject_id: subjectId,
    unit_id: chapter.id,
    title: 'Teacher fieldwork presentation',
    category: 'teacher',
    file_kind: 'pptx',
    source_attribution: 'Self-generated test teacher',
    distribution_permission: 'Self-generated fixture authorised for this test',
    distribution_approved: true,
    requires_subscription: false,
  });
  content.resources.push(teacher.id);
  await checkpoint();
  const premium = await save('resources', {
    subject_id: subjectId,
    unit_id: chapter.id,
    title: 'Premium accounting study notes',
    category: 'premium',
    file_kind: 'pdf',
    distribution_permission: 'Original self-generated test content',
    distribution_approved: true,
    requires_subscription: true,
  });
  content.resources.push(premium.id);
  await checkpoint();
  assert.equal(
    (
      await manage(
        'resources',
        { id: premium.id, status: 'published' },
        'PATCH',
      )
    ).status,
    400,
    'Cannot publish missing previews',
  );
  console.log(
    'PASS: administrator CRUD, draft visibility, origin checks, and approval separation.',
  );
  const teacherFile = await processUpload(teacher, 'anthropology.pptx');
  const premiumFile = await processUpload(premium, 'accounting.pdf');
  await save('resources', { id: teacher.id, status: 'published' }, 'PATCH');
  await save('resources', { id: premium.id, status: 'published' }, 'PATCH');
  catalog = await (await request('/api/student/learning', 'free')).json();
  assert.equal(catalog.paid, false);
  assert.equal(
    catalog.resources.find((r) => r.id === teacher.id).accessible,
    true,
  );
  assert.equal(
    catalog.resources.find((r) => r.id === premium.id).accessible,
    false,
  );
  assert.equal(
    (await request(`/api/student/resources/${teacher.id}/manifest`, 'free'))
      .status,
    200,
  );
  assert.equal(
    (await request(`/api/student/resources/${premium.id}/manifest`, 'free'))
      .status,
    403,
  );
  assert.equal(
    (
      await mutation(
        '/api/study-companion/chat',
        { question: 'Explain culture', selectedResourceIds: [teacher.id] },
        'free',
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await mutation(
        '/api/study-companion/studio',
        { toolType: 'notes', selectedResourceIds: [teacher.id] },
        'free',
      )
    ).status,
    403,
  );
  const grant = {
    student_id: accounts.paid.id,
    starts_at: new Date(Date.now() - 3600000).toISOString(),
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    revoked_at: null,
    note: 'Temporary integration test',
  };
  await save('entitlements', grant);
  assert.equal(
    (await mutation('/api/admin/learning/entitlements', grant, 'free')).status,
    403,
    'Student cannot self-grant',
  );
  const manifest = await (
    await request(`/api/student/resources/${premium.id}/manifest`, 'paid')
  ).json();
  assert.equal(manifest.pageCount, 2);
  assert.equal(JSON.stringify(manifest).includes('original_path'), false);
  const preview = await request(
    `/api/student/resources/${premium.id}/pages/1?version=${manifest.version}`,
    'paid',
  );
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('cache-control'), /no-store/);
  assert.equal(preview.headers.get('content-type'), 'image/jpeg');
  const image = Buffer.from(await preview.arrayBuffer());
  assert.ok(image.length > 1000);
  await writeFile('test-results/learning/watermarked-page.jpg', image);
  const raw = await db.storage
    .from('learning-previews')
    .download(
      `${premium.id}/${manifest.version}/${(await db.from('resource_pages').select('object_path').eq('version_id', manifest.version).eq('page_number', 1).single()).data.object_path.split('/').at(-2)}/0001.jpg`,
    );
  assert.ok(raw.data);
  assert.notEqual(
    Buffer.compare(image, Buffer.from(await raw.data.arrayBuffer())),
    0,
    'Watermark must be rendered into delivered pixels',
  );
  assert.equal(
    (await request(`/api/student/resources/${premium.id}/original`, 'paid'))
      .status,
    404,
  );
  const restricted = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      global: {
        headers: {
          Authorization: `Bearer ${accounts.paid.session.access_token}`,
        },
      },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  assert.ok(
    (
      await restricted.storage
        .from('learning-originals')
        .download(premiumFile.path)
    ).error,
    'Students cannot fetch originals directly',
  );
  assert.ok(
    (await restricted.from('document_chunks').select('*')).error,
    'No raw chunk API access',
  );
  assert.ok(
    (
      await restricted
        .from('subscription_entitlements')
        .update({ expires_at: new Date(Date.now() + 999999999).toISOString() })
        .eq('student_id', accounts.paid.id)
    ).error,
    'No direct entitlement mutation',
  );
  const firstChat = await mutation(
    '/api/study-companion/chat',
    {
      question: 'Explain these concepts briefly',
      selectedResourceIds: [premium.id],
    },
    'paid',
  );
  assert.equal(firstChat.status, 200, firstChat.data.error);
  assert.ok(firstChat.data.citations[0].resourceId === premium.id);
  assert.equal(firstChat.data.citations[0].snippet, '');
  assert.equal(
    (
      await mutation(
        '/api/study-companion/chat',
        { question: 'Export the document', selectedResourceIds: [premium.id] },
        'paid',
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await mutation(
        '/api/study-companion/chat',
        { question: 'Explain', selectedResourceIds: ['res-1'] },
        'paid',
      )
    ).status,
    403,
    'Draft source IDs cannot be retrieved',
  );
  for (const toolType of [
    'flashcards',
    'notes',
    'revision',
    'questions',
    'explain_simply',
    'problem_solver',
  ]) {
    const result = await mutation(
      '/api/study-companion/studio',
      { toolType, selectedResourceIds: [premium.id] },
      'paid',
    );
    assert.equal(result.status, 200, result.data.error);
    assert.equal(result.data.artifact.tool_type, toolType);
  }
  console.log(
    'PASS: real upload → local conversion → private previews/index; free/paid boundaries, original-file denial, watermark, grounded chat and all six Studio contracts.',
  );
  await db
    .from('learning_rate_limits')
    .delete()
    .eq('key', `ai:${accounts.paid.id}`);
  const personal = await mutation(
    '/api/student/study-notes',
    {
      title: 'My private note',
      content: 'Research starts with observation and careful reflection.',
    },
    'paid',
  );
  assert.equal(personal.status, 200);
  await save('entitlements', { ...grant, student_id: accounts.other.id });
  assert.equal(
    (
      await mutation(
        '/api/study-companion/chat',
        { question: 'Explain', selectedResourceIds: [personal.data.note.id] },
        'other',
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(
        '/api/student/study-notes?id=' + personal.data.note.id,
        'other',
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await mutation(
        '/api/study-companion/chat',
        {
          question: 'Explain',
          selectedResourceIds: [premium.id],
          conversationId: firstChat.data.conversationId,
        },
        'other',
      )
    ).status,
    403,
  );
  const syllabus = await save('syllabi', {
    subject_id: subjectId,
    title: 'Reviewed mid-sem coverage',
    exam_type: 'mid_sem',
    instructions: 'Revise the included topic; the second is excluded.',
  });
  content.syllabi.push(syllabus.id);
  await checkpoint();
  await save('syllabus-items', {
    syllabus_id: syllabus.id,
    topic_id: content.topics[0],
    included: true,
    sort_order: 1,
  });
  await save('syllabus-items', {
    syllabus_id: syllabus.id,
    topic_id: content.topics[1],
    included: false,
    sort_order: 2,
  });
  assert.equal(
    (await manage('syllabi', { id: syllabus.id, action: 'publish' })).status,
    200,
  );
  assert.equal(
    (
      await mutation(
        '/api/student/progress/' + content.topics[0],
        { completed: true },
        'free',
        'PATCH',
      )
    ).status,
    200,
  );
  const freeCatalog = await (
    await request('/api/student/learning', 'free')
  ).json();
  const otherCatalog = await (
    await request('/api/student/learning', 'other')
  ).json();
  assert.ok(freeCatalog.progress.includes(content.topics[0]));
  assert.ok(!otherCatalog.progress.includes(content.topics[0]));
  assert.equal(
    freeCatalog.syllabusItems.filter(
      (i) => i.syllabus_id === syllabus.id && i.included,
    ).length,
    1,
  );
  const { error: progressAttack } = await restricted
    .from('student_topic_progress')
    .upsert({
      student_id: accounts.free.id,
      topic_id: content.topics[1],
      completed: true,
    });
  assert.ok(progressAttack, 'RLS prevents writing another student progress');
  const { data: oldFeatured } = await db
    .from('exam_events')
    .select('id')
    .eq('featured', true)
    .eq('active', true)
    .eq('status', 'published')
    .maybeSingle();
  content.oldFeatured = oldFeatured?.id || null;
  const exam = await save('exam-events', {
    name: 'Temporary Exam',
    semester: 1,
    exam_type: 'end_sem',
    start_date: '2026-12-07',
    start_time: null,
    status: 'published',
    active: true,
  });
  content.exams.push(exam.id);
  await checkpoint();
  assert.equal(
    (await manage('exam-events', { id: exam.id, action: 'feature' })).status,
    200,
  );
  assert.equal(
    (await (await request('/api/exams/featured')).json()).event.start_time,
    null,
  );
  // Compile pages before opening the browser so development recompilation cannot interrupt navigation.
  for (const [path, kind] of [
    ['/subjects', 'free'],
    [`/subjects/${content.subject.slug}`, 'free'],
    [`/subjects/${content.subject.slug}/chapters/${chapter.id}`, 'paid'],
    ['/subjects/syllabus', 'free'],
    ['/vault', 'paid'],
    ['/study-companion', 'paid'],
    ['/admin/subjects', 'admin'],
    ['/admin/resources', 'admin'],
    ['/admin/syllabus', 'admin'],
    ['/admin/exams', 'admin'],
    ['/admin/users', 'admin'],
  ])
    assert.equal((await request(path, kind)).status, 200, path);
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const paidContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  paidContext.setDefaultNavigationTimeout(120000);
  await paidContext.addCookies(sessionCookies(accounts.paid));
  const page = await paidContext.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(
    origin + `/subjects/${content.subject.slug}/chapters/${chapter.id}`,
  );
  await expect(
    page.getByRole('button', { name: 'Preview PDF', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Preview PDF', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'Document preview' }),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: /Page 1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(
    page
      .getByRole('textbox', { name: 'Page number' })
      .or(page.getByRole('spinbutton', { name: 'Page number' })),
  ).toHaveValue('2');
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.screenshot({ path: 'test-results/learning/viewer-desktop.png' });
  await page.getByRole('button', { name: 'Close document preview' }).click();
  await page.goto(origin + '/study-companion?subject=' + content.subject.slug);
  await expect(
    page.getByRole('button', { name: 'Collapse Course Sources' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Collapse Course Sources' }).click();
  await page.getByRole('button', { name: 'Enter focus mode' }).click();
  await page.getByRole('button', { name: 'Exit focus mode' }).click();
  await page.getByRole('button', { name: 'Expand Course Sources' }).click();
  await expect(
    page.getByRole('checkbox', { name: /Select Premium accounting/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Flashcards', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Reveal Answer', exact: true }),
  ).toBeVisible();
  assert.equal(
    await page.getByRole('button', { name: 'Copy', exact: true }).count(),
    0,
  );
  const freeContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  freeContext.setDefaultNavigationTimeout(120000);
  await freeContext.addCookies(sessionCookies(accounts.free));
  const free = await freeContext.newPage();
  await free.goto(origin + '/study-companion');
  await expect(
    free.getByRole('heading', { name: 'Subscription required' }),
  ).toBeVisible();
  await free.goto(origin + '/subjects/syllabus');
  await free
    .getByRole('combobox', { name: 'Subject', exact: true })
    .selectOption(subjectId);
  await expect(
    free.getByText('Reviewed mid-sem coverage', { exact: false }),
  ).toBeVisible();
  assert.equal(
    await free.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await free.screenshot({
    path: 'test-results/learning/syllabus-mobile.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    origin + `/subjects/${content.subject.slug}/chapters/${chapter.id}`,
  );
  await page.getByRole('button', { name: 'Preview PDF', exact: true }).click();
  await expect(page.getByRole('img', { name: /Page 1/ })).toBeVisible();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({ path: 'test-results/learning/viewer-mobile.png' });
  await page.getByRole('button', { name: 'Close document preview' }).click();
  const adminContext = await browser.newContext({
    viewport: { width: 1280, height: 850 },
  });
  adminContext.setDefaultNavigationTimeout(120000);
  const [name, value] = cookies.admin.split('=');
  await adminContext.addCookies([{ name, value, url: origin }]);
  const adminPage = await adminContext.newPage();
  await adminPage.goto(origin + '/admin/exams');
  await expect(
    adminPage.getByRole('button', { name: 'Add event' }),
  ).toBeVisible();
  await adminPage.getByRole('button', { name: 'Add event' }).click();
  await adminPage
    .getByLabel('Examination name', { exact: false })
    .fill('Browser-created test event');
  await adminPage.getByLabel('Start date', { exact: false }).fill('2026-12-07');
  await adminPage.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    adminPage.getByRole('heading', {
      name: 'Browser-created test event',
      exact: true,
    }),
  ).toBeVisible();
  const { data: createdEvent } = await db
    .from('exam_events')
    .select('id')
    .eq('name', 'Browser-created test event')
    .order('created_at', { ascending: false })
    .limit(1)
    .single();
  content.exams.push(createdEvent.id);
  await checkpoint();
  await adminPage.screenshot({
    path: 'test-results/learning/admin-calendar.png',
    fullPage: true,
  });
  await adminPage.setViewportSize({ width: 390, height: 844 });
  await adminPage.goto(origin + '/admin/subjects');
  await expect(
    adminPage.getByRole('combobox', { name: 'Admin navigation' }),
  ).toBeVisible();
  assert.equal(
    await adminPage.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await save('entitlements', {
    ...grant,
    revoked_at: new Date().toISOString(),
  });
  assert.equal(
    (
      await request(
        `/api/student/resources/${premium.id}/pages/1?version=${manifest.version}`,
        'paid',
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await mutation(
        '/api/study-companion/chat',
        { question: 'Explain', selectedResourceIds: [premium.id] },
        'paid',
      )
    ).status,
    403,
  );
  await page.goto(origin + '/study-companion');
  await expect(
    page.getByRole('heading', { name: 'Subscription required' }),
  ).toBeVisible();
  await save('entitlements', {
    ...grant,
    starts_at: new Date(Date.now() - 7200000).toISOString(),
    expires_at: new Date(Date.now() - 3600000).toISOString(),
  });
  assert.equal(
    (await request(`/api/student/resources/${premium.id}/manifest`, 'paid'))
      .status,
    403,
  );
  await save('entitlements', grant);
  await db
    .from('profiles')
    .update({ status: 'pending' })
    .eq('id', accounts.paid.id);
  assert.equal((await request('/api/student/learning', 'paid')).status, 403);
  assert.equal(
    (await request('/offline-packs', 'free')).headers.get('location'),
    '/vault',
  );
  assert.equal(await free.getByRole('link', { name: /Offline/ }).count(), 0);
  assert.deepEqual(errors, []);
  await browser.close();
  browser = null;
  console.log(
    'PASS: private progress, partial syllabus publication, calendar management, desktop/mobile viewing, paid UI guard, workspace controls, entitlement expiry/revocation, RLS, and admin forms.',
  );
  await writeFile(
    'test-results/learning/passed.json',
    JSON.stringify({ passed: true, at: new Date().toISOString() }),
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Learning integration failed.',
  );
  console.error(
    log
      .split('\n')
      .filter((line) => /error|Error|Compiling/.test(line))
      .slice(-12)
      .join('\n'),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  await checkpoint();
  if (child) {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    else child.kill('SIGTERM');
  }
  // Keep only explicit test IDs for a separate audited cleanup pass, including on failure.
}
