import test from 'node:test';
import assert from 'node:assert/strict';
import { createPracticeXpStore } from '../../src/lib/practice-xp.mjs';

function memoryStorage() {
  const records = new Map();
  return {
    get length() { return records.size; },
    key: index => [...records.keys()][index] ?? null,
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    clear: () => records.clear(),
  };
}
function store(storage, extra = {}) {
  return createPracticeXpStore({ studentId: 'student', pointsPerCorrect: 10, getStorage: () => storage, ...extra });
}
const completion = (attemptId, correctAnswers = 3) => ({ attemptId, correctAnswers, questionCount: 5 });

test('starts at 850; adds completed attempts once and survives a new store instance', () => {
  const storage = memoryStorage();
  const xp = store(storage);
  assert.equal(xp.getServerSnapshot(), 850);
  assert.equal(xp.getSnapshot(), 850);
  assert.deepEqual(xp.recordCompletion(completion('first')), { saved: true, amount: 30 });
  assert.equal(xp.getSnapshot(), 880);
  xp.recordCompletion(completion('first'));
  assert.equal(xp.getSnapshot(), 880);
  xp.recordCompletion(completion('second', 2));
  assert.equal(xp.getSnapshot(), 900);
  const reopened = store(storage);
  assert.equal(reopened.getSnapshot(), 900);
  reopened.recordCompletion(completion('first'));
  assert.equal(reopened.getSnapshot(), 900);
  // Separate attempts from another tab retain both records.
  store(storage).recordCompletion(completion('third', 1));
  assert.equal(xp.getSnapshot(), 910);
});

test('zero-correct attempts earn zero; uncompleted attempts have no record', () => {
  const storage = memoryStorage();
  const xp = store(storage);
  assert.equal(xp.getSnapshot(), 850);
  assert.equal(storage.length, 0);
  assert.deepEqual(xp.recordCompletion(completion('zero', 0)), { saved: true, amount: 0 });
  assert.equal(xp.getSnapshot(), 850);
});

test('student namespaces isolate saved progress', () => {
  const storage = memoryStorage();
  store(storage).recordCompletion(completion('first'));
  assert.equal(store(storage, { studentId: 'another-student' }).getSnapshot(), 850);
  const realStudent = store(storage, { studentId: 'real-student', startingBalance: 0 });
  assert.equal(realStudent.getSnapshot(), 0);
  realStudent.recordCompletion(completion('first'));
  assert.equal(realStudent.getSnapshot(), 30);
  assert.equal(store(storage).getSnapshot(), 880);
});

test('corrupt records are ignored while valid rewards are preserved; clearing resets balance', () => {
  const storage = memoryStorage();
  const xp = store(storage);
  xp.recordCompletion(completion('first'));
  const key = storage.key(0);
  const valid = JSON.parse(storage.getItem(key));
  storage.setItem('lockdin:practice-xp:v1:student:broken', '{invalid');
  storage.setItem('unrelated', '1000000');
  storage.setItem('lockdin:practice-xp:v1:student:forged', JSON.stringify({ ...valid, attemptId: 'forged', amount: 1000000 }));
  assert.equal(xp.getSnapshot(), 880);
  storage.clear();
  assert.equal(xp.getSnapshot(), 850);
});

test('blocked, full, and silently discarding storage never report a successful award', () => {
  const denied = store(null, { getStorage: () => { throw new Error('SecurityError'); } });
  assert.equal(denied.getSnapshot(), 850);
  assert.deepEqual(denied.recordCompletion(completion('first')), { saved: false, amount: 30 });
  const fullStorage = memoryStorage();
  fullStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  const full = store(fullStorage);
  assert.equal(full.recordCompletion(completion('first')).saved, false);
  assert.equal(full.getSnapshot(), 850);
  const discarded = memoryStorage();
  discarded.setItem = () => {};
  assert.equal(store(discarded).recordCompletion(completion('first')).saved, false);
});

test('notifies all local subscribers and filters cross-tab storage changes; cleanup removes listeners', () => {
  let external;
  let disconnected = false;
  const xp = store(memoryStorage(), { subscribeExternalChange: callback => { external = callback; return () => { disconnected = true; }; } });
  let changes = 0;
  const unsubscribe = xp.subscribe(() => changes++);
  xp.recordCompletion(completion('first'));
  assert.equal(changes, 1);
  external('unrelated');
  assert.equal(changes, 1);
  external('lockdin:practice-xp:v1:student:second');
  external(null);
  assert.equal(changes, 3);
  unsubscribe();
  assert.equal(disconnected, true);
});

test('rejects invalid reward input', () => {
  const xp = store(memoryStorage());
  for (const invalid of [{ ...completion('first'), correctAnswers: -1 }, { ...completion('first'), correctAnswers: 6 }, { ...completion('first'), correctAnswers: 1.5 }, { ...completion('first'), questionCount: 0 }, completion(''), completion('invalid:key')]) {
    assert.equal(xp.recordCompletion(invalid).saved, false);
  }
  assert.equal(xp.getSnapshot(), 850);
});
