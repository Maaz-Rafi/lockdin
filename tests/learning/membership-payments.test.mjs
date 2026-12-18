
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { isAllowedWebhookTarget, razorpayGateway, readWebhook, settlement, testGateway, verifySignature } from '../../supabase/functions/_shared/membership-payments.ts';
import { getBillingDiagnostics, isCheckoutEnabled, isTestCheckoutEnabled } from '../../src/lib/billing/checkout-gate.mjs';
import { streamStudyContent } from '../../src/lib/gemini/stream-study.mjs';

test('checkout accepts only test credentials and signatures bind to both stored IDs', async () => {
  assert.equal(testGateway('rzp_live_example', 'sample'), null);
  assert.equal(testGateway('rzp_test_example', '') , null);
  const config = testGateway('rzp_test_example', 'synthetic');
  const message = 'order_a|pay_b';
  const sig = createHmac('sha256', config.secret).update(message).digest('hex');
  assert.equal(await verifySignature(config.secret, message, sig), true);
  assert.equal(await verifySignature(config.secret, 'order_c|pay_b', sig), false);
});

test('webhook verifies exact UTF-8 bytes and rejects changed bodies and absent event IDs', async () => {
  const text = JSON.stringify({ event: 'payment.captured', note: '₹', created_at: 1_750_000_000,
    payload: { payment: { entity: { id: 'pay_fixture' } } } });
  const signature = createHmac('sha256', 'synthetic').update(text).digest('hex');
  const create = (body, id) => new Request('https://example.test/webhook', {
    method: 'POST', body, headers: { 'x-razorpay-signature': signature, ...(id ? { 'x-razorpay-event-id': id } : {}) },
  });
  const event = await readWebhook(create(text, 'evt_fixture'), 'synthetic');
  assert.equal(event.paymentId, 'pay_fixture');
  assert.equal(event.at, 1_750_000_000);
  assert.equal(await readWebhook(create(text + ' ', 'evt_fixture'), 'synthetic'), null);
  assert.equal(await readWebhook(create(text), 'synthetic'), null);
  assert.equal(settlement({ id: 'pay_fixture', order_id: 'order_saved', amount: 12900, currency: 'INR' }, event).p_order, 'order_saved');
});

test('the budget is reserved for each attempt and can block the fallback before network I/O', async () => {
  const prompts = [];
  let sent = 0;
  const deny = Object.assign(new Error('Budget exhausted'), { status: 429 });
  await assert.rejects(streamStudyContent({
    apiKey: 'fixture-key', model: 'gemini-3.8-flash', prompt: 'primary', fallbackPrompt: 'fallback',
    beforeAttempt: async prompt => { prompts.push(prompt); if (prompt === 'fallback') throw deny; },
  }, {
    signal: new AbortController().signal,
    fetcher: async () => { sent++; return new Response(null, { status: 503 }); },
  }), error => error === deny);
  assert.deepEqual(prompts, ['primary', 'fallback']);
  assert.equal(sent, 1);
});

test('staging checkout gate enforces test-only credentials, staging target, flag, and optional allowlist', () => {
  const stagingBase = {
    NODE_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: 'https://hlhjukqalaprooxxqqje.supabase.co',
    RAZORPAY_KEY_ID: 'rzp_test_123456',
    RAZORPAY_KEY_SECRET: 'secret_value',
    MEMBERSHIP_TEST_CHECKOUT: 'true',
  };
  const paused = { ...stagingBase, MEMBERSHIP_TEST_CHECKOUT_USERS: 'student-1' };
  assert.equal(isTestCheckoutEnabled('student-1', paused), false, 'existing checkout configuration stays paused by default');
  assert.equal(isTestCheckoutEnabled('student-1', { ...paused, MEMBERSHIP_CHECKOUT_ENABLED: 'true' }), true);
  assert.equal(isTestCheckoutEnabled('student-1', stagingBase), false);
  assert.equal(isTestCheckoutEnabled('student-1', {
    ...stagingBase, MEMBERSHIP_CHECKOUT_ENABLED: 'true', MEMBERSHIP_TEST_CHECKOUT_USERS: 'student-1, student-2',
  }), true);
  assert.equal(isTestCheckoutEnabled('student-1', {
    ...stagingBase, MEMBERSHIP_CHECKOUT_ENABLED: 'true', NODE_ENV: 'development', MEMBERSHIP_TEST_CHECKOUT_USERS: undefined,
  }), false);
  assert.equal(isTestCheckoutEnabled('student-1', {
    ...stagingBase, MEMBERSHIP_CHECKOUT_ENABLED: 'true', NODE_ENV: 'development', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
    MEMBERSHIP_TEST_CHECKOUT_USERS: undefined,
  }), true);
  assert.equal(isTestCheckoutEnabled('student-1', { ...stagingBase, MEMBERSHIP_TEST_CHECKOUT: undefined }), false);
  assert.equal(isTestCheckoutEnabled('student-1', { ...stagingBase, RAZORPAY_KEY_ID: 'rzp_live_123456' }), false);
  assert.equal(
    isTestCheckoutEnabled('student-1', { ...stagingBase, NEXT_PUBLIC_SUPABASE_URL: 'https://cbspfkhtjigovxjhfrst.supabase.co' }),
    false,
  );
  const gated = { ...stagingBase, MEMBERSHIP_CHECKOUT_ENABLED: 'true', MEMBERSHIP_TEST_CHECKOUT_USERS: 'student-1, student-2' };
  assert.equal(isTestCheckoutEnabled('student-1', gated), true);
  assert.equal(isTestCheckoutEnabled('student-3', gated), false);
  const diag = getBillingDiagnostics({ ...stagingBase, MEMBERSHIP_TEST_CHECKOUT: undefined });
  assert.equal(diag.targetOk, true);
  assert.equal(diag.credentialsOk, true);
  assert.equal(diag.flagEnabled, false);
  assert.equal(diag.checkoutEnabled, false);
  assert.equal(diag.enabled, false);
  assert.equal(diag.allowlistRequired, true);
  assert.equal(getBillingDiagnostics(stagingBase).enabled, false);
  assert.equal(getBillingDiagnostics({ ...stagingBase, MEMBERSHIP_CHECKOUT_ENABLED: 'true', MEMBERSHIP_TEST_CHECKOUT_USERS: 'student-1' }).enabled, true);
  assert.equal(isTestCheckoutEnabled('student-2', { ...stagingBase, MEMBERSHIP_CHECKOUT_ENABLED: 'true', MEMBERSHIP_TEST_CHECKOUT_USERS: 'student-1' }), false);
  assert.equal(isTestCheckoutEnabled('student-1', { ...stagingBase, MEMBERSHIP_TEST_CHECKOUT_USERS: ' ,  ' }), false);
  assert.equal(getBillingDiagnostics({ ...stagingBase, MEMBERSHIP_TEST_CHECKOUT_USERS: ' ,  ' }).allowlistConfigured, false);
});

test('webhook target allowlist is default-deny and blocks Production without explicit approval', () => {
  const staging = 'https://hlhjukqalaprooxxqqje.supabase.co';
  const local = 'http://127.0.0.1:54321';
  const prod = 'https://cbspfkhtjigovxjhfrst.supabase.co';

  assert.equal(isAllowedWebhookTarget(staging, {}), false, 'unset env must be blocked');
  assert.equal(isAllowedWebhookTarget(staging, { ALLOWED_SUPABASE_URLS: '' }), false, 'empty allowlist must be blocked');
  assert.equal(isAllowedWebhookTarget('not-a-url', { ALLOWED_SUPABASE_URLS: staging }), false, 'malformed URL must be blocked');
  assert.equal(isAllowedWebhookTarget('http://example.com', { ALLOWED_SUPABASE_URLS: 'http://example.com' }), false, 'non-local http must be blocked');
  assert.equal(isAllowedWebhookTarget(staging, { ALLOWED_SUPABASE_URLS: staging }), true, 'staging allowed when allowlisted');
  assert.equal(isAllowedWebhookTarget(local, { ALLOWED_SUPABASE_URLS: `${staging}, ${local}` }), true, 'local allowed when allowlisted');
  assert.equal(isAllowedWebhookTarget(prod, { ALLOWED_SUPABASE_URLS: prod }), false, 'production blocked by default even if allowlisted');
  assert.equal(isAllowedWebhookTarget(prod, { ALLOWED_SUPABASE_URLS: prod, BILLING_PRODUCTION_APPROVED: 'true' }), true, 'production allowed only with explicit approval');
});

test('production live checkout requires explicit approval and supports all approved students unless allowlisted', () => {
  assert.equal(razorpayGateway('rzp_live_example', 'sample', false), null);
  assert.deepEqual(razorpayGateway('rzp_live_example', 'sample', true), { key: 'rzp_live_example', secret: 'sample' });

  const prodBase = {
    NODE_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: 'https://cbspfkhtjigovxjhfrst.supabase.co',
    RAZORPAY_KEY_ID: 'rzp_live_123456',
    RAZORPAY_KEY_SECRET: 'live_secret',
    MEMBERSHIP_CHECKOUT_ENABLED: 'true',
  };

  assert.equal(isCheckoutEnabled('student-1', prodBase), false, 'production live checkout stays off without BILLING_PRODUCTION_APPROVED');
  assert.equal(
    isCheckoutEnabled('student-1', { ...prodBase, BILLING_PRODUCTION_APPROVED: 'true' }),
    true,
    'approved production live checkout allows any approved student by default',
  );
  assert.equal(
    isCheckoutEnabled('student-2', { ...prodBase, BILLING_PRODUCTION_APPROVED: 'true', MEMBERSHIP_TEST_CHECKOUT_USERS: 'student-1' }),
    false,
    'optional allowlist still restricts when configured',
  );
  assert.equal(
    isCheckoutEnabled('student-1', {
      ...prodBase,
      BILLING_PRODUCTION_APPROVED: 'true',
      RAZORPAY_KEY_ID: 'rzp_test_123456',
      MEMBERSHIP_TEST_CHECKOUT: 'true',
    }),
    true,
    'approved production also supports Razorpay Test Mode when explicitly flagged',
  );

  const liveDiag = getBillingDiagnostics({ ...prodBase, BILLING_PRODUCTION_APPROVED: 'true' });
  assert.equal(liveDiag.enabled, true);
  assert.equal(liveDiag.mode, 'live');
  assert.equal(liveDiag.productionApproved, true);
  assert.equal(liveDiag.liveCredentialsOk, true);
});
