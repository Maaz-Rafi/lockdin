import assert from 'node:assert/strict';
import test from 'node:test';
import { currentSemesterId, openingSemester } from '../../src/components/admin/admin-semester.mjs';

const semesters = [
  { id: 's1', batch_id: 'b1', status: 'published', is_current: false },
  { id: 's2', batch_id: 'b1', status: 'published', is_current: true },
  { id: 'x1', batch_id: 'b2', status: 'published', is_current: true },
];
const batches = (current) => [{ id: 'b1', current_semester_id: current }, { id: 'b2', current_semester_id: 'x1' }];

test('Admin opens in the semester the batch is in now', () => {
  assert.equal(openingSemester({ batches: batches('s2'), semesters }).semester, 's2');
  assert.equal(currentSemesterId(batches('s2'), semesters, 'b2'), 'x1');
  assert.deepEqual(openingSemester({ batches: [], semesters: [] }), { batch: 'all', semester: 'all', now: '' });
});

test('a pick is kept until the batch moves to a new semester', () => {
  const saved = { batch: 'b1', semester: 's1' };
  assert.equal(openingSemester({ batches: batches('s2'), semesters, ...saved, seen: 's2' }).semester, 's1', 'looking back at semester 1 on purpose');
  assert.equal(openingSemester({ batches: batches('s2'), semesters, ...saved, seen: 's1' }).semester, 's2', 'picked before the batch moved');
  assert.equal(openingSemester({ batches: batches('s2'), semesters, ...saved, seen: null }).semester, 's2', 'saved by an older version');
  assert.equal(openingSemester({ batches: batches('s2'), semesters, batch: 'b1', semester: 'x1', seen: 's2' }).semester, 's2', 'another batch');
  assert.equal(openingSemester({ batches: batches('s2'), semesters, batch: 'b1', semester: 'all', seen: 's2' }).semester, 'all');
});

test('a batch without its own semesters keeps the pick made from the full list', () => {
  const batches = [{ id: 'new', current_semester_id: null }];
  const semesters = [{ id: 'one', batch_id: 'old', status: 'published', is_current: false }, { id: 'two', batch_id: 'old', status: 'published', is_current: true }];
  assert.equal(openingSemester({ batches, semesters, batch: null, semester: null, seen: null }).semester, 'two');
  assert.equal(openingSemester({ batches, semesters, batch: 'new', semester: 'one', seen: 'two' }).semester, 'one');
});
