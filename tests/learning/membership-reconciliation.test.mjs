import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutOutcome } from '../../supabase/functions/_shared/membership-payments.ts';

const order = { id: 'order_Test', receipt: 'fixture', amount: 12900, status: 'created', currency: 'INR' };
const attempt = { id: 'pay_Test', order_id: order.id, amount: order.amount, currency: order.currency };

test('unattempted and failed checkouts can release reservations', () => {
  assert.equal(checkoutOutcome(order, []).kind, 'unpaid');
  assert.equal(checkoutOutcome({ ...order, status: 'attempted' }, [{ ...attempt, status: 'failed', captured: false }]).kind, 'unpaid');
});

test('authorizations and a paid order with a delayed payment record retain reservations', () => {
  assert.equal(checkoutOutcome(order, [{ ...attempt, status: 'authorized', captured: false }]).kind, 'awaiting_capture');
  assert.equal(checkoutOutcome({ ...order, status: 'paid' }, []).kind, 'awaiting_capture');
});

test('only a matching captured payment can qualify for settlement', () => {
  const captured = { ...attempt, status: 'captured', captured: true };
  assert.equal(checkoutOutcome(order, [captured]).payment.id, attempt.id);
  assert.throws(() => checkoutOutcome(order, [{ ...captured, amount: 100 }]), /could not be verified/);
  assert.throws(() => checkoutOutcome(order, [{ ...captured, order_id: 'order_Other' }]), /could not be verified/);
  assert.throws(() => checkoutOutcome(order, [captured, { ...captured, id: 'pay_Other' }]), /could not be verified/);
});
