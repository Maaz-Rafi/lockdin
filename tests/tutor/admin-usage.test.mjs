import assert from 'node:assert/strict';
import test from 'node:test';
import { usageLines } from '../../src/components/ai/admin-usage.mjs';

const row = (task, model, more) => ({ task, model, calls: 1, failed: 0, input: 0, output: 0, inr: 0, guessed: 0, ...more });

test('searches and spoken letters are never shown as tokens, and a search is not a second call', () => {
  const { total, work, services } = usageLines([
    row('tutor-write', 'gpt-6-luna', { calls: 3, input: 9000, output: 4000, inr: '1.5' }),
    row('tutor-web', 'gpt-6-luna', { input: 20000, output: 500, inr: 0.2 }),
    row('tutor-web', 'gpt-web-search', { input: 2, inr: 1.8 }),
    row('tutor-voice', 'kokoro-82m', { calls: 10, input: 5000, inr: 0.4 }),
    row('something-new', 'gpt-9', { inr: 0.1 }),
  ]);
  assert.equal(total.calls, 15);
  assert.equal(total.input, 29000);
  assert.equal(total.searches, 2);
  assert.equal(total.letters, 5000);
  assert.ok(Math.abs(total.inr - 4) < 1e-9);
  assert.equal(work[0].name, 'AI Tutor: web searches');
  for (const lines of [work, services]) assert.ok(Math.abs(lines.reduce((sum, line) => sum + line.inr, 0) - total.inr) < 1e-9, 'nothing is left out of a table');
});

test('an empty month is an empty month', () => assert.equal(usageLines(null).total.inr, 0));
