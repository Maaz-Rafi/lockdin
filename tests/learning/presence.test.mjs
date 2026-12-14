import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countActivePresenceKeys,
  formatPresenceBanner,
  isEligiblePresenceAccount,
  PRESENCE_STALE_MS,
  summarizePresenceSnapshots,
} from '../../src/lib/presence/logic.mjs';
import { deriveOpaquePresenceKey } from '../../src/lib/presence/server.mjs';

test('presence eligibility counts approved real students only and excludes admins, unapproved, and test accounts', () => {
  assert.deepEqual(
    isEligiblePresenceAccount({ status: 'approved', role: 'student', email: 'ananya.bba@tapmi.edu.in' }),
    { eligible: true },
  );
  assert.deepEqual(
    isEligiblePresenceAccount({ status: 'approved', role: 'admin', email: 'owner@tapmi.edu.in' }),
    { eligible: false, reason: 'non_student' },
  );
  assert.deepEqual(
    isEligiblePresenceAccount({ status: 'pending', role: 'student', email: 'pending@tapmi.edu.in' }),
    { eligible: false, reason: 'unapproved' },
  );
  assert.deepEqual(
    isEligiblePresenceAccount({ status: 'approved', role: 'student', email: 'test+user@example.com' }),
    { eligible: false, reason: 'test_account' },
  );
});

test('opaque presence keys hide user UUIDs while staying deterministic across tabs', () => {
  const keyA = deriveOpaquePresenceKey('11111111-1111-4111-8111-111111111111', 'test-secret');
  const keyB = deriveOpaquePresenceKey('11111111-1111-4111-8111-111111111111', 'test-secret');
  const keyC = deriveOpaquePresenceKey('22222222-2222-4222-8222-222222222222', 'test-secret');
  assert.equal(keyA, keyB);
  assert.notEqual(keyA, keyC);
  assert.equal(keyA.includes('11111111'), false);
  assert.equal(keyA.length, 32);
});

test('multi-tab deduplication, hidden sessions, and 2-minute staleness work accurately', () => {
  const now = 1_800_000_000_000;
  const state = {
    studentOneKey: [
      { active: true, ts: now - 10_000 },
      { active: true, ts: now - 5_000 },
    ],
    studentTwoKey: [
      { active: true, ts: now - 30_000 },
    ],
    hiddenStudentKey: [
      { active: false, ts: now - 1_000 },
    ],
    staleStudentKey: [
      { active: true, ts: now - (PRESENCE_STALE_MS + 5_000) },
    ],
  };
  assert.equal(countActivePresenceKeys(state, now), 2);
});

test('under-five privacy threshold and truthful exam wording work without inflation', () => {
  assert.equal(formatPresenceBanner(0), 'Be among the first today');
  assert.equal(formatPresenceBanner(4), 'Be among the first today');
  assert.equal(formatPresenceBanner(5), '5 students using LOCKD.IN now');
  assert.equal(formatPresenceBanner(18, 3), 'Exam in 3 days · 18 students using LOCKD.IN now');
  assert.equal(formatPresenceBanner(3, 3), 'Be among the first today');
});

test('summarizePresenceSnapshots computes real IST peak today and 7-day hourly series', () => {
  const now = new Date('2026-12-14T12:30:00.000Z'); // 18:00 IST on 14 Dec 2026
  const empty = summarizePresenceSnapshots([], now);
  assert.equal(empty.available, false);
  assert.equal(empty.peakToday, null);

  const populated = summarizePresenceSnapshots(
    [
      { snapshot_at: '2026-12-13T18:00:00.000Z', active_count: 9 }, // 23:30 IST 13 Dec
      { snapshot_at: '2026-12-14T05:10:00.000Z', active_count: 14 }, // 10:40 IST 14 Dec
      { snapshot_at: '2026-12-14T05:15:00.000Z', active_count: 22 }, // 10:45 IST 14 Dec
      { snapshot_at: '2026-12-14T12:15:00.000Z', active_count: 7 }, // 17:45 IST 14 Dec
    ],
    now,
  );
  assert.equal(populated.available, true);
  assert.equal(populated.peakToday, 22);
  assert.equal(populated.latestCount, 7);
  assert.equal(populated.hourly.length, 7 * 24);
  const hour10 = populated.hourly.find((h) => h.hourStartIso === '2026-12-14T04:30:00.000Z'); // 10:00 IST
  assert.ok(hour10);
  assert.equal(hour10.peakCount, 22);
  assert.equal(hour10.avgCount, 18);
  assert.equal(hour10.samples, 2);
});
