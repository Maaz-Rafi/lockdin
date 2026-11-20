import test from 'node:test';
import assert from 'node:assert/strict';
import { isAuthorizedOpenAICanary } from '../../src/lib/ai/openai-canary-policy.mjs';

const authorized = {
  student: null, feature: 'evaluation', actor: 'openai-academic',
  canaryRun: 'luna-pdf-retest-20261118', expectedRun: 'luna-pdf-retest-20261118',
  stagingProject: true, liveApproved: true, hasApiKey: true,
};

test('permits only the fixed admin evaluation canary on the approved staging run', () => {
  assert.equal(isAuthorizedOpenAICanary(authorized), true);
  assert.equal(isAuthorizedOpenAICanary({ ...authorized, student: 'student-1' }), false);
  assert.equal(isAuthorizedOpenAICanary({ ...authorized, feature: 'study' }), false);
  assert.equal(isAuthorizedOpenAICanary({ ...authorized, actor: 'other-admin-operation' }), false);
  assert.equal(isAuthorizedOpenAICanary({ ...authorized, canaryRun: 'different-run' }), false);
  assert.equal(isAuthorizedOpenAICanary({ ...authorized, stagingProject: false }), false);
  assert.equal(isAuthorizedOpenAICanary({ ...authorized, liveApproved: false }), false);
  assert.equal(isAuthorizedOpenAICanary({ ...authorized, hasApiKey: false }), false);
});
