
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect as baseExpect } from '@playwright/test';
import { ADMIN_COOKIE, hashPassword, issuePasswordSession } from '../../src/lib/auth/password.mjs';
import { startSupabaseFixture } from './supabase-fixture.mjs';

const expect = baseExpect.configure({ timeout: 30_000 });
const origin = 'http://localhost:3187';
const fixture = await startSupabaseFixture();
const password = randomBytes(24).toString('hex');
const config = { email: 'fixture@example.test', passwordHash: await hashPassword(password), secret: randomBytes(32).toString('hex') };
const require = createRequire(import.meta.url);
const app = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--webpack', '--port', '3187'], {
  env: { ...process.env, ADMIN_EMAIL: config.email, ADMIN_PASSWORD_HASH: config.passwordHash,
    ADMIN_SESSION_SECRET: config.secret, NEXT_PUBLIC_SUPABASE_URL: fixture.url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-anon-key', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-key' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(origin, { redirect: 'manual' })).ok) break; } catch {}
    if (app.exitCode !== null || attempt > 120) throw new Error('Local start failed.');
    await delay(250);
  }
  assert.equal((await fetch(origin + '/premium', { redirect: 'manual' })).status, 307);
  assert.equal((await fetch(origin + '/api/student/membership')).status, 401);
  assert.equal((await fetch(origin + '/api/admin/membership')).status, 401);

  fixture.profiles.get(fixture.studentId).status = 'approved';
  fixture.profiles.get(fixture.secondId).status = 'approved';
  const purchaseId = randomUUID();
  fixture.purchases.push({ id: purchaseId, student_id: fixture.studentId, amount: 12900, state: 'captured' });
  const purchaseCookie = id => 'sb-127-auth-token=base64-' + Buffer.from(JSON.stringify(fixture.session(id))).toString('base64url');
  const ownerHeaders = { cookie: purchaseCookie(fixture.studentId) };
  const otherHeaders = { cookie: purchaseCookie(fixture.secondId) };
  assert.equal((await fetch(origin + '/api/student/ai-usage')).status,401);
  const myAI=await fetch(origin+'/api/student/ai-usage?student='+fixture.secondId,{headers:ownerHeaders});
  const otherAI=await fetch(origin+'/api/student/ai-usage?student='+fixture.studentId,{headers:otherHeaders});
  assert.equal(myAI.status,200);
  assert.equal(otherAI.status,200);
  assert.deepEqual((await myAI.json()).usage,{study:7});
  assert.deepEqual((await otherAI.json()).usage,{quiz:1});
  assert.equal((await fetch(origin+'/api/admin/ai-management',{headers:otherHeaders})).status,403);
  const ownerHistory = await fetch(origin + '/api/student/membership', { headers: ownerHeaders });
  const otherHistory = await fetch(origin + '/api/student/membership', { headers: otherHeaders });
  assert.equal(ownerHistory.status, 200);
  assert.equal(otherHistory.status, 200);
  assert.equal((await ownerHistory.json()).purchases[0].id, purchaseId);
  assert.deepEqual((await otherHistory.json()).purchases, []);
  const crossAccount = await fetch(origin + '/api/student/membership', {
    method: 'POST', headers: { ...otherHeaders, origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'resume', id: purchaseId }),
  });
  assert.equal(crossAccount.status, 404);
  const patch = await fetch(origin + '/api/student/membership', { method: 'PATCH', headers: otherHeaders });
  assert.equal(patch.status, 405);
  const companion = headers => fetch(origin + '/api/study-companion/chat', {
    method: 'POST', headers: { ...headers, origin, 'Content-Type': 'application/json' }, body: '{}',
  });
  const deniedPremium = await companion(otherHeaders);
  assert.equal(deniedPremium.status, 403);
  assert.equal((await deniedPremium.json()).code, 'SUBSCRIPTION_REQUIRED');
  assert.equal((await companion(ownerHeaders)).status, 400, 'Premium request passed access checks and reached input validation');
  const value = 'base64-' + Buffer.from(JSON.stringify(fixture.session(fixture.studentId))).toString('base64url');
  const studentCookie = { name: 'sb-127-auth-token', value, url: origin };
  const plans = [
    { id: 'monthly', name: 'Monthly', months: 1, amount: 12900 },
    { id: 'six-month', name: 'Six Months', months: 6, amount: 59400 },
    { id: 'yearly', name: 'Yearly', months: 12, amount: 94800 },
  ].map((v, i) => ({ ...v, enabled: true, position: i + 1, description: 'Prepaid Premium',
    quote: { listed: v.amount, amount: v.amount, discounts: [], campaignEnd: null, revision: 1 } }));
  const trial = { title: 'Founding Batch Access', description: 'Synthetic staging offer',
    startsAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86_400_000).toISOString() };
  const membership = { premium: true, approved: true, trial, paidUntil: null, scheduledAt: null, grantUntil: null, pending: false };

  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const tries = { free: '3 tries', plus: 'All month' };
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    let shown = { membership, checkoutReady: false };
    const context = await browser.newContext({ viewport });
    await context.addCookies([studentCookie]);
    await context.route('**/api/student/membership/state', route => route.fulfill({ json: { trial } }));
    await context.route('**/api/student/membership', async route => {
      if (route.request().method() === 'GET') return route.fulfill({
        json: { offers: plans, purchases: [], ...shown, compare: { guide: { free: '1 chapter', plus: 'Every chapter' }, lockie: tries, explain: tries, papers: tries }, testCheckout: false, asOf: Date.now() },
      });
      const input = route.request().postDataJSON();
      assert.equal(input.action, 'quote');
      assert.equal(input.coupon, 'DEMO');
      return route.fulfill({ json: { quote: { ...plans[0].quote, amount: 9000,
        discounts: [{ name: 'Test discount', amount: 3900, banner: false }] } } });
    });
    const page = await context.newPage();
    await page.goto(origin + '/premium');
    await expect(page.getByRole('heading', { name: /Everything is unlocked/ })).toBeVisible();
    await expect(page.getByRole('group', { name: /^Launch Pass until/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Add more time' })).toHaveCount(0);
    shown = { membership: { ...membership, premium: false, trial: null }, checkoutReady: false };
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Unlock the whole semester' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Coming soon' })).toBeDisabled();
    shown = { ...shown, checkoutReady: true };
    await page.reload();
    await page.getByRole('button', { name: /^1 month/ }).click();
    await expect(page.getByRole('group', { name: 'LOCKD+ for 1 month: ₹129' })).toBeVisible();
    await page.getByRole('button', { name: 'I have a coupon' }).click();
    await page.getByLabel('Coupon code').fill('DEMO');
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Pay ₹90' })).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('link', { name: 'Check my payment' }).click();
    await expect(page.getByRole('heading', { name: 'My payments' })).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const denied = await context.request.get(origin + '/api/admin/membership');
    assert.equal(denied.status(), 403);
    await context.close();
  }

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addCookies([{ name: ADMIN_COOKIE, value: issuePasswordSession(config), url: origin }]);
  await context.route('**/api/admin/membership?*', route => route.fulfill({ json: {
    plans: plans.map(item => ({ id: item.id, published: item, draft: null, revision: 1 })),
    campaign: { title: trial.title, description: trial.description, enabled: false, starts_at: null, expires_at: null },
    students: [], grants: [], audit: [], purchases: [], promotions: [],
    report: { byPlan: {}, redemptions: {} }, asOf: Date.now(),
  } }));
  const page = await context.newPage();
  await page.goto(origin + '/admin/memberships');
  await expect(page.getByRole('heading', { name: 'Memberships & Billing' })).toBeVisible();
  await page.getByRole('button', { name: 'Plans', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Monthly.*Published revision/ })).toBeVisible();
  await page.getByRole('button', { name: 'Launch Campaign', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Disabled' })).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await context.close();
  console.log('Membership desktop/mobile, coupon quote, campaign controls, cross-account payment and AI usage privacy, and Premium route boundaries passed.');
} finally {
  await browser?.close();
  app.kill();
  await fixture.close();
}
