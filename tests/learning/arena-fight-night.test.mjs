import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { arenaLine, posterLines } from '../../src/lib/arena-poster.mjs';

test('poster names keep every word and never split one', () => {
  for (const name of ['Principles of Management', 'Finance', 'Business Statistics and Decision Making', 'A']) {
    const { lines, longest } = posterLines(name);
    assert.equal(lines.join(' '), name);
    assert.equal(longest, Math.max(...lines.map((line) => line.length)));
  }
  assert.deepEqual(posterLines('  '), { lines: [''], longest: 1 });
});

test('Lockie lines stay the same for the same round and always name the rival', () => {
  assert.equal(arenaLine('locked', 3, 'Kabir'), arenaLine('locked', 3, 'Kabir'));
  for (let round = 0; round < 15; round++) {
    for (const moment of ['think', 'right', 'wrong', 'late', 'race', 'hurry', 'locked', 'both']) {
      const line = arenaLine(moment, round, 'Kabir');
      assert.ok(line);
      assert.doesNotMatch(line, /\{name\}|\u2014/);
    }
  }
});

test('one code box covers 1v1 and group codes, and free students can still join groups', () => {
  const box = readFileSync('src/components/battles/CodeJoin.tsx', 'utf8');
  assert.match(box, /code\.length === 6[\s\S]*action: 'join', code/);
  assert.match(box, /action: 'request-seat', code/);
  assert.ok(box.indexOf("action: 'join', code") < box.indexOf('paid === false'), 'the group join must come before the LOCKD+ check');
});
