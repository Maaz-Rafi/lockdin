import assert from 'node:assert/strict';
import test from 'node:test';
import { bestPlan, daysLeft, freeTries, memberUse, monthsLater, passDots, planChoices, untilTomorrow } from '../../src/lib/billing/plans.mjs';
import { planChips, planHelp } from '../../src/lib/billing/help.mjs';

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

test('the days left go down every day at midnight in India, whatever hour it was bought', () => {
  // Bought on 27 December at 9 pm in India, for 30 days: it ends on 26 January at 9 pm.
  const bought = Date.UTC(2026, 11, 27, 15, 30), end = bought + 30 * DAY;
  const at = (day, hour) => Date.UTC(2026, 11, day, hour - 5, -30);
  assert.deepEqual([daysLeft(end, at(27, 21)), daysLeft(end, at(27, 23)), daysLeft(end, at(28, 0)), daysLeft(end, at(28, 14)), daysLeft(end, at(29, 1))], [30, 30, 29, 29, 28]);
  assert.equal(daysLeft(end, end - 60_000), 0);
  for (const day of [27, 28, 29, 31]) assert.equal(passDots(bought, end, at(day, 22)).filter(Boolean).length, daysLeft(end, at(day, 22)));
  assert.equal(untilTomorrow(at(28, 23)), 3_600_000);
});

test('Lockie answers plan questions himself and leaves study questions alone', () => {
  assert.equal(planChips('/premium').length, 4);
  assert.equal(planChips('/vault').length, 0);
  for (const { prompt } of planChips('/my-subscription')) assert.ok(planHelp(prompt, '/my-subscription').actions.length, prompt);
  assert.match(planHelp('money got deducted but premium is locked', '/dashboard').answer, /Do not pay twice/);
  assert.match(planHelp('how do i cancel', '/premium').answer, /pay once/);
  for (const study of ['why does the World War end', 'cancel the common factor in 6/9', 'explain human capital', 'what is renewable energy', 'when does the product life cycle end', 'what is the journal entry when payment is pending', 'when does the insurance premium expire']) assert.equal(planHelp(study, '/study'), null, study);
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
