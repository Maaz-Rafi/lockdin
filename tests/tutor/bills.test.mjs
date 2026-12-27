import assert from 'node:assert/strict';
import test from 'node:test';
import { FROM_START, googleReminder, nextDue, reminder, sum } from '../../src/lib/billing/reminders.mjs';

const openai = { name: 'OpenAI', service: 'openai', balanceUsd: 5, leftInr: 450, warnInr: 200, perDayInr: 10, refused: false };
const domain = { name: 'Domain', service: null, dueOn: '2027-01-20', remindDays: 30, repeats: 'yearly', amountInr: 800 };

test('a prepaid balance warns early, turns red at ₹10, and stays quiet otherwise', () => {
  assert.equal(reminder(openai), null);
  assert.equal(reminder({ ...openai, leftInr: 200 }).level, 'soon');
  assert.equal(reminder({ ...openai, leftInr: 10 }).level, 'urgent');
  assert.match(reminder({ ...openai, leftInr: -4 }).text, /₹0\.00 left/);
  assert.equal(reminder({ ...openai, balanceUsd: null, leftInr: null }), null, 'nothing typed in yet');
});

test('a busy week warns before the rupee limit does', () => {
  assert.match(reminder({ ...openai, leftInr: 450, perDayInr: 200 }).text, /about 2 more days/);
});

test('a company that refuses requests is reported even when the numbers look fine', () => {
  assert.equal(reminder({ ...openai, refused: true }).level, 'urgent');
});

test('dated bills remind in time and stay until they are paid', () => {
  assert.equal(reminder(domain, '2026-12-20'), null);
  assert.equal(reminder(domain, '2026-12-21').level, 'soon');
  assert.match(reminder(domain, '2027-01-19').text, /₹800\) is due tomorrow/);
  assert.equal(reminder(domain, '2027-02-20').level, 'urgent');
  assert.equal(reminder({ ...domain, dueOn: null }), null);
});

test('paying moves a bill to its next date', () => {
  assert.equal(nextDue('2027-01-31', 'monthly'), '2027-02-28');
  assert.equal(nextDue('2026-12-15', 'monthly'), '2027-01-15');
  assert.equal(nextDue('2028-02-29', 'yearly'), '2029-02-28');
  assert.equal(nextDue('2027-01-31', 'once'), null);
});

test('Google’s free voice reminds from 70%', () => {
  const at = (chars) => ({ chapterChars: chars, doubtChars: 0, limit: 950000 });
  assert.equal(googleReminder(at(600000), true), null);
  assert.equal(googleReminder(at(700000), true).level, 'soon');
  assert.equal(googleReminder(at(940000), false).level, 'urgent');
});

test('money put in, less AI usage, is what is left', () => {
  const bill = { service: 'openai', balanceUsd: 10, balanceAt: FROM_START, leftInr: 712.35 };
  assert.deepEqual(sum(bill, 90), { putInInr: 900, usedInr: 187.65, fromStart: true });
  assert.equal(sum({ ...bill, balanceAt: '2026-12-28T00:00:00Z' }, 90).fromStart, false);
  assert.equal(sum({ ...bill, balanceAt: '2026-01-01T00:00:00+00:00' }, 90).fromStart, true, 'the database writes the date its own way');
  assert.equal(sum({ ...bill, balanceUsd: null, leftInr: null }, 90).putInInr, null);
  assert.equal(sum(domain, 90).usedInr, null);
});
