
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { readWebhook, settlement, testGateway, verifySignature } from '../../supabase/functions/_shared/membership-payments.ts';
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
