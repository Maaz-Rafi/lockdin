// Uses the existing loopback-only Supabase test stack and synthetic accounts.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect as baseExpect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { ADMIN_COOKIE, hashPassword, issuePasswordSession } from '../../src/lib/auth/password.mjs';

const settings = JSON.parse((await readFile(process.env.LOCKDIN_LOCAL_SUPABASE_STATUS || 'test-results/chapter-supabase/status.private.json', 'utf8')).replace(/^\uFEFF/, ''));
assert.equal(new URL(settings.API_URL).origin, 'http://127.0.0.1:55481');
const port = process.argv.includes('--workflow-only') ? '3023' : '3022';
const origin = 'http://localhost:' + port;
const expect = baseExpect.configure({ timeout: 90000 });
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const db = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, options);
const anon = createClient(settings.API_URL, settings.ANON_KEY, options);
const samples = [];
const files = [];
const run = randomUUID().slice(0, 8);
const admin = { email: 'experience-admin@example.invalid', secret: randomBytes(32).toString('hex'), passwordHash: await hashPassword(randomBytes(32).toString('hex')) };

function value(result) {
  if (result.error) throw Error(result.error.code || result.error.status || 'Local fixture request failed');
  return result.data;
}

async function student(label) {
  const email = 'experience-' + run + '-' + label + '@example.invalid';
  const { user } = value(await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { full_name: 'Synthetic student ' + label } }));
  samples.push(user.id);
  assert.match(user.id, /^[0-9a-f-]{36}$/);
  const sql = "insert into auth.identities(id,provider_id,user_id,identity_data,provider,created_at,updated_at) values (gen_random_uuid(),'" +
    user.id + "','" + user.id + "',jsonb_build_object('sub','" + user.id + "','email','" + email + "','email_verified',true),'google',now(),now());";
  execFileSync('docker', ['exec', '-i', 'supabase_db_chapter-supabase', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], { input: sql, stdio: ['pipe','ignore','pipe'], timeout: 15000 });
  value(await db.from('profiles').update({ status: 'approved' }).eq('id', user.id));
  const { properties } = value(await db.auth.admin.generateLink({ type: 'magiclink', email }));
  const { session } = value(await anon.auth.verifyOtp({ type: 'magiclink', token_hash: properties.hashed_token }));
  const encoded = 'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
  const chunks = encoded.match(/.{1,3000}/g);
  return { id: user.id, cookies: chunks.map((chunk, index) => ({
    name: chunks.length === 1 ? 'sb-127-auth-token' : 'sb-127-auth-token.' + index, value: chunk, url: origin,
  })) };
}

const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', port, '--hostname', '127.0.0.1'], {
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: settings.API_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY: settings.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: settings.SERVICE_ROLE_KEY, NEXT_PUBLIC_APP_URL: origin, ADMIN_EMAIL: admin.email, ADMIN_PASSWORD_HASH: admin.passwordHash,
    ADMIN_SESSION_SECRET: admin.secret, MEMBERSHIP_AI_MODE: 'synthetic', MEMBERSHIP_AI_STAGING_USERS: '', LOCKDIN_OPENAI_LIVE_APPROVED: 'false' },
  stdio: ['ignore','pipe','pipe'],
});
let log = '';
for (const stream of [child.stdout,child.stderr]) stream.on('data', data => { log += data; });
let browser;
const studentApi = origin + '/api/student/feedback';
const adminApi = origin + '/api/admin/student-feedback';
const writeHeaders = { Origin: origin };
try {
  const [a, b] = [await student('A'), await student('B')];
  for (let n = 0; !log.includes('Ready'); n++) {
    if (n > 160 || child.exitCode !== null) throw Error('Local app did not start.');
    await delay(250);
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const owner = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const other = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const staff = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await owner.addCookies(a.cookies);
  await other.addCookies(b.cookies);
  await staff.addCookies([{ name: ADMIN_COOKIE, value: issuePasswordSession(admin), url: origin }]);
  for (const context of [owner, other, staff]) context.setDefaultNavigationTimeout(120000);
  const page = await owner.newPage();
  await page.goto(origin + '/dashboard');
  await expect(page.getByRole('heading', { name: 'Your academic comeback starts here.' })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('2 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByText('1 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: /time to lock in/ })).toBeVisible();
  assert.equal(value(await db.from('student_introduction').select('outcome').eq('student_id', a.id).single()).outcome,'skipped');
  const second = await other.newPage();
  await second.goto(origin + '/dashboard');
  await second.getByRole('button', { name: 'Next', exact: true }).click();
  await second.getByRole('button', { name: 'Next', exact: true }).click();
  await second.getByRole('button', { name: 'Start Studying', exact: true }).click();
  await expect(second.getByRole('dialog')).toBeHidden();
  assert.equal(value(await db.from('student_introduction').select('outcome').eq('student_id', b.id).single()).outcome,'completed');

  await page.goto(origin + '/settings');
  await page.getByRole('button', { name: 'Replay Introduction' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('link', { name: 'Report a Problem' }).click();
  await page.waitForURL(/\/feedback\?new=/);
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('technical');
  await page.getByLabel('Subject', { exact: true }).fill('Synthetic experience test ' + run);
  await page.getByLabel('Description', { exact: true }).fill('A test report submitted from a narrow mobile browser.');
  const png = await sharp({ create: { width: 12, height: 12, channels: 3, background: '#9cf30a' } }).png().toBuffer();
  await page.getByLabel('Screenshot', { exact: false }).setInputFiles({ name: 'fixture.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByText('Screenshot attached.')).toBeVisible();
  await page.getByRole('link', { name: 'Open report' }).click();
  await page.waitForURL(/\/feedback\?id=/);
  const id = new URL(page.url()).searchParams.get('id');
  files.push(id + '.webp');
  assert.equal((await other.request.get(studentApi + '?id=' + id)).status(),404);
  assert.equal((await other.request.get(studentApi + '?id=' + id + '&image=1')).status(),404);
  assert.equal((await fetch(studentApi + '?id=' + id)).status,401);
  assert.equal((await owner.request.get(adminApi)).status(),403);
  const image = await owner.request.get(studentApi + '?id=' + id + '&image=1');
  assert.equal(image.status(),200);
  assert.equal(image.headers()['content-type'],'image/webp');
  assert.match(image.headers()['cache-control'],/no-store/);
  assert.ok((await anon.storage.from('student-feedback-images').download(id + '.webp')).error);
  const quizId = randomUUID();
  value(await db.from('quiz_arena_requests').insert({ student_id: a.id, request_id: quizId, selection: {}, free: true,
    lease_until: new Date().toISOString(), result: { questions: [{ question: 'Synthetic arithmetic question', correctIndex: 0 }] } }));
  for (const [context, expected] of [[owner, true], [other, false]]) {
    const contextual = await context.request.post(studentApi, { headers: writeHeaders, data: { id: randomUUID(), title: 'Context fixture',
      description: 'Check that only the quiz owner can attach the question reference.', page: '/quiz',
      reference: quizId, questionIndex: 0, category: 'quiz' } });
    assert.equal(contextual.status(), 201);
    assert.equal((await contextual.json()).contextAttached, expected);
  }
  const malformedId = randomUUID();
  assert.equal((await owner.request.post(studentApi, { headers: writeHeaders, data: { id: malformedId, title: 'Invalid screenshot fixture',
    description: 'The report survives image rejection.', category: 'general' } })).status(),201);
  assert.equal((await owner.request.put(studentApi + '?id=' + malformedId, { headers: { ...writeHeaders, 'Content-Type': 'image/png' }, data: 'not an image' })).status(),400);
  assert.equal((await owner.request.get(studentApi + '?id=' + malformedId)).status(),200);

  const adminPage = await staff.newPage();
  await adminPage.goto(origin + '/admin/student-feedback');
  await adminPage.getByRole('button', { name: id.slice(0,8), exact: true }).click();
  await adminPage.getByRole('combobox', { name: 'Status', exact: true }).selectOption('resolved');
  await adminPage.getByLabel('Private internal note').fill('Fixture staff note');
  await adminPage.getByLabel('Internal resolution summary').fill('Fixture resolution summary');
  await adminPage.getByLabel('Response to the student').fill('Your test report was reviewed.');
  await adminPage.getByRole('button', { name: 'Save update' }).click();
  await expect(adminPage.getByText('Report updated.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Your test report was reviewed.')).toBeVisible();
  assert.equal((await page.getByText('Fixture staff note').count()),0);
  await page.goto(origin + '/notifications');
  await expect(page.getByText('Your feedback has a response', { exact: true })).toBeVisible();
  assert.equal((await other.request.get(origin + '/api/student/notifications')).status(),200);
  assert.doesNotMatch(await (await other.request.get(origin + '/api/student/notifications')).text(),/feedback has a response/);
  await adminPage.goto(origin + '/admin/settings');
  await adminPage.getByRole('button', { name: 'Preview introduction' }).click();
  await expect(adminPage.getByRole('dialog', { name: 'Introduction preview' })).toBeVisible();
  await adminPage.keyboard.press('Escape');
  await page.goto(origin + '/dashboard');
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Student navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open navigation menu' })).toBeFocused();

  const sizes = process.argv.includes('--workflow-only') ? [] : [[360,780],[390,844],[768,1024],[1440,900],[844,390]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({width,height});
    for (const path of ['/dashboard','/vault','/study-companion','/quiz','/arena','/rescue-kit','/premium','/community','/feedback']) {
      await page.goto(origin + path);
      await page.locator('main').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow on ' + path + ' at ' + width);
    }
    await adminPage.setViewportSize({width,height});
    for (const path of ['/admin/student-feedback','/admin/ai-management','/admin/resources','/admin/memberships']) {
      await adminPage.goto(origin + path);
      await adminPage.locator('main').first().waitFor();
      assert.ok(await adminPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow on ' + path + ' at ' + width);
    }
    console.log('PASS: student and admin page widths at ' + width + ' × ' + height);
  }
  console.log('PASS: introduction outcomes and replay, administrator preview, private screenshot validation, owner isolation and targeted resolution notices.');
} catch (error) {
  console.error(log.split('\n').slice(-16).join('\n'));
  throw error;
} finally {
  await browser?.close();
  child.kill();
  if (files.length) await db.storage.from('student-feedback-images').remove(files);
  for (const id of samples) {
    await db.from('app_inbox_events').delete().eq('student_id',id);
    await db.auth.admin.deleteUser(id);
  }
}
