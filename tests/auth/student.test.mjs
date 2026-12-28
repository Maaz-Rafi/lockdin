import test from 'node:test';
import assert from 'node:assert/strict';
import { communityInvite, communityInviteDestination, studentDecision, isStudentPath } from '../../src/lib/auth/student-policy.mjs';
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
test('a proven college email is enough without Google, an unproven one is not', () => {
  const plain = { id: 'student-id', email: 'aarav.tapmiblr2026@learner.manipal.edu', email_confirmed_at: '2026-11-09', identities: [{ provider: 'email', identity_data: { email: 'aarav.tapmiblr2026@learner.manipal.edu', email_verified: true } }] };
  assert.equal(studentDecision(plain, { id: plain.id, status: 'approved', college_verified_at: '2027-01-03' }).authorized, true);
  assert.equal(studentDecision(plain, { id: plain.id, status: 'approved', college_verified_at: null }).reason, 'identity');
  assert.equal(studentDecision(plain, { id: 'other', status: 'approved', college_verified_at: '2027-01-03' }).authorized, false);
  assert.equal(studentDecision(plain, { id: plain.id, status: 'suspended', college_verified_at: '2027-01-03' }).reason, 'suspended');
  assert.equal(studentDecision(plain, null, true).status, 503);
});
test('Community invitations resume only at a valid local room URL', () => {
  const room = '15bcdab3-e967-4800-8a25-b139d9ba3026';
  const token = 'a'.repeat(43);
  const invite = communityInvite(room, token);
  assert.equal(communityInviteDestination(invite), '/community?room=' + room + '&invite=' + token);
  assert.equal(communityInviteDestination('https://example.invalid'), null);
  assert.equal(communityInviteDestination(invite + ':extra'), null);
  assert.equal(communityInvite(room, token + '&other=value'), null);
});

test('nested and file-like student paths are protected, public login is separate', () => {
  for (const path of ['/dashboard', '/quiz', '/subjects/accounting', '/vault/file.pdf', '/community', '/community/moderation']) assert.equal(isStudentPath(path), true);
  for (const path of ['/login', '/admin-login', '/quiz-fake', '/']) assert.equal(isStudentPath(path), false);
});
