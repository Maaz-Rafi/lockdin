import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdultAIEligible, readAdultAIEligibility } from '../../src/lib/ai/adult-eligibility.mjs';

const approvedAdult = {
  role: 'student', status: 'approved', ai_age_verified_at: '2026-11-20T12:00:00.000Z',
};

test('only an approved student with a valid admin verification timestamp is eligible', () => {
  assert.equal(isAdultAIEligible(approvedAdult), true);
  assert.equal(isAdultAIEligible({ ...approvedAdult, status: 'pending' }), false);
  assert.equal(isAdultAIEligible({ ...approvedAdult, role: 'admin' }), false);
  assert.equal(isAdultAIEligible({ ...approvedAdult, ai_age_verified_at: null }), false);
  assert.equal(isAdultAIEligible({ ...approvedAdult, ai_age_verified_at: 'not-a-date' }), false);
  assert.equal(isAdultAIEligible(null), false);
});

test('eligibility reads fail closed when profile storage is unavailable', async () => {
  const db = { from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: approvedAdult, error: null }) }) }),
  }) };
  assert.deepEqual(await readAdultAIEligibility(db, 'student-1'), { state: 'available', eligible: true });

  const denied = { from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: '42703' } }) }) }),
  }) };
  assert.deepEqual(await readAdultAIEligibility(denied, 'student-1'), { state: 'unavailable', eligible: false });

  const rejected = { from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...approvedAdult, ai_age_verified_at: null }, error: null }) }) }),
  }) };
  assert.deepEqual(await readAdultAIEligibility(rejected, 'student-1'), { state: 'available', eligible: false });
});
