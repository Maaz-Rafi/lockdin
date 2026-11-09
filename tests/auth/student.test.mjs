import test from 'node:test';
import assert from 'node:assert/strict';
import { studentDecision, isStudentPath } from '../../src/lib/auth/student-policy.mjs';
const user = { id: 'student-id', email: 'student@example.com', email_confirmed_at: '2026-11-09', identities: [{ provider: 'google', identity_data: { email: 'student@example.com', email_verified: true } }] };
test('only verified Google users with their own approved profile enter student routes', () => {
  assert.equal(studentDecision(user, { id: user.id, status: 'approved' }).authorized, true);
  for (const status of ['pending', 'suspended', 'banned', 'unknown']) assert.equal(studentDecision(user, { id: user.id, status }).authorized, false);
  assert.equal(studentDecision(null, null).status, 401);
  assert.equal(studentDecision(user, null).reason, 'profile');
  assert.equal(studentDecision(user, { id: 'other-user', status: 'approved' }).authorized, false);
  assert.equal(studentDecision(user, null, true).status, 503);
  assert.equal(studentDecision({ ...user, identities: [], user_metadata: { status: 'approved', role: 'admin' } }, { id: user.id, status: 'approved' }).authorized, false);
});
test('nested and file-like student paths are protected, public login is separate', () => {
  for (const path of ['/dashboard', '/quiz', '/subjects/accounting', '/vault/file.pdf']) assert.equal(isStudentPath(path), true);
  for (const path of ['/login', '/admin-login', '/quiz-fake', '/']) assert.equal(isStudentPath(path), false);
});
