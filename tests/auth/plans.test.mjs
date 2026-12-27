import assert from 'node:assert/strict';
import test from 'node:test';
import { bestPlan, daysLeft, freeTries, memberUse, monthsLater, passDots, planChoices } from '../../src/lib/billing/plans.mjs';

const offer = (id, months, amount, extra = {}) => ({ id, name: id, months, amount, quote: { listed: amount, amount, discounts: [] }, ...extra });
const offers = [offer('m', 1, 12900), offer('h', 6, 59400), offer('y', 12, 94800)];
const DAY = 86_400_000;

test('plans show the real price per month and what they save', () => {
  assert.deepEqual(planChoices(offers).map((p) => [p.label, p.perMonth, p.saving]),
    [['1 month', 12900, 0], ['6 months', 9900, 18000], ['12 months', 7900, 60000]]);
  assert.equal(bestPlan(offers).id, 'y');
  assert.equal(bestPlan([]), null);
  const sale = { ...offers[0], quote: { listed: 12900, amount: 9900, discounts: [] } };
  assert.equal(planChoices([sale])[0].saving, 3000);
  assert.deepEqual(planChoices([offer('Basic', 1, 100), offer('Extra', 1, 200)]).map((p) => p.label), ['Basic', 'Extra']);
});

test('the comparison follows the limits set by the admin', () => {
  const gate = { tier: 'premium', enabled: true, free_trial_credits: 3, monthly_free_limit: 0, daily_limit: null };
  assert.equal(freeTries(gate), '3 tries');
  assert.equal(freeTries({ ...gate, free_trial_credits: 1 }), '1 try');
  assert.equal(freeTries({ ...gate, monthly_free_limit: 1 }), '1 a month');
  assert.equal(freeTries({ ...gate, free_trial_credits: 0 }), 'No');
  assert.equal(freeTries({ ...gate, tier: 'free' }), 'Free');
  assert.equal(freeTries({ ...gate, enabled: false }), 'Off');
  assert.equal(memberUse(gate), 'All month');
  assert.equal(memberUse({ ...gate, daily_limit: 20 }), '20 a day');
});

test('the pass counts days right and always keeps one dot while it runs', () => {
  const start = Date.UTC(2026, 11, 27);
  assert.equal(daysLeft(start + 30 * DAY, start), 30);
  assert.equal(daysLeft(start - 1, start), 0);
  const month = passDots(start, start + 31 * DAY, start + DAY);
  assert.deepEqual([month.length, month.filter(Boolean).length], [31, 30]);
  assert.equal(passDots(start, start + 365 * DAY, start).length, 53);
  assert.equal(passDots(start, start + 31 * DAY, start + 31 * DAY - 1).filter(Boolean).length, 1);
});

test('months later never slips into the month after', () => {
  assert.equal(monthsLater(Date.UTC(2026, 11, 28), 12).slice(0, 10), '2027-12-28');
  assert.equal(monthsLater(Date.UTC(2027, 0, 31), 1).slice(0, 10), '2027-02-28');
});
