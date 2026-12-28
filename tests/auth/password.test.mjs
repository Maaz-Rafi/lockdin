import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { hashPassword, checkPassword, passwordConfigured, issuePasswordSession, verifyPasswordSession, SESSION_SECONDS, effectiveOrigin, isAllowedGoogleUser, safeAdminDestination, sameOrigin, createLoginLimiter } from '../../src/lib/auth/password.mjs';

const hash = await hashPassword('a-long-test-password');
const config = { email: 'maazrafi111@gmail.com', passwordHash: hash, secret: randomBytes(48).toString('hex') };

test('passwords use salted hashes; wrong and malformed input is rejected', async () => {
  assert.notEqual(hash, await hashPassword('a-long-test-password'));
  assert.equal(await checkPassword('a-long-test-password', hash), true);
  assert.equal(await checkPassword('wrong', hash), false);
  assert.equal(await checkPassword({}, hash), false);
  assert.equal(await checkPassword('a-long-test-password', 'broken'), false);
  await assert.rejects(hashPassword('short'));
});

test('sessions expire at eight hours and reject forged, future, and malformed tokens', () => {
  const now = 1000000;
  const token = issuePasswordSession(config, now);
  assert.equal(verifyPasswordSession(token, config, now), true);
  assert.equal(verifyPasswordSession(token, config, now + SESSION_SECONDS * 1000 - 1), true);
  assert.equal(verifyPasswordSession(token, config, now + SESSION_SECONDS * 1000), false);
  assert.equal(verifyPasswordSession(token, config, now - 1000), false);
  assert.equal(verifyPasswordSession(token + 'forged', config, now), false);
  assert.equal(verifyPasswordSession(token + '.extra', config, now), false);
  assert.equal(verifyPasswordSession('invalid', config, now), false);
});

test('password, email, or secret changes invalidate old sessions; missing config is locked', async () => {
  const token = issuePasswordSession(config);
  assert.equal(verifyPasswordSession(token, { ...config, passwordHash: await hashPassword('a-new-test-password') }), false);
  assert.equal(verifyPasswordSession(token, { ...config, email: 'other@gmail.com' }), false);
  assert.equal(verifyPasswordSession(token, { ...config, secret: 'different-secret-that-is-long-enough' }), false);
  assert.equal(verifyPasswordSession(token, { ...config, secret: '' }), false);
  assert.equal(passwordConfigured({}), false);
});

test('only a verified Google identity for the owner is authorized', () => {
  const user = { email: config.email, email_confirmed_at: '2026-11-09', identities: [{ provider: 'google', identity_data: { email: config.email, email_verified: true } }] };
  assert.equal(isAllowedGoogleUser(user, config.email), true);
  assert.equal(isAllowedGoogleUser(user, 'someoneelse@gmail.com'), false);
  assert.equal(isAllowedGoogleUser({ ...user, email_confirmed_at: null }, config.email), false);
  assert.equal(isAllowedGoogleUser({ ...user, identities: [{ provider: 'email' }], user_metadata: { role: 'admin' } }, config.email), false);
  assert.equal(isAllowedGoogleUser({ ...user, identities: [{ provider: 'google', identity_data: { email: config.email, email_verified: false } }] }, config.email), false);
  assert.equal(isAllowedGoogleUser(null, config.email), false);
  // The owner's own student account may have moved to a college email. The Google identity still counts, nothing else does.
  assert.equal(isAllowedGoogleUser({ ...user, email: 'x.tapmiblr2026@learner.manipal.edu' }, config.email), true);
  assert.equal(isAllowedGoogleUser({ ...user, identities: [{ provider: 'google', identity_data: { email: 'other@gmail.com', email_verified: true } }] }, config.email), false);
});

test('redirects stay inside canonical admin paths', () => {
  assert.equal(safeAdminDestination('/admin/questions'), '/admin/questions');
  for (const value of ['https://evil.example', '//evil.example', '/admin/../login', '/admin/%2f%2fevil', '/admin\\evil', '/admin?next=https://evil.example', null]) {
    assert.equal(safeAdminDestination(value), '/admin');
  }
});

test('login and logout reject absent and foreign origins', () => {
  assert.equal(sameOrigin(new Request('http://localhost:3001/api/auth/admin/password', { headers: { origin: 'http://localhost:3001' } })), true);
  assert.equal(sameOrigin(new Request('http://localhost:3001/api/auth/admin/logout')), false);
  assert.equal(sameOrigin(new Request('http://localhost:3001/api/auth/admin/password', { headers: { origin: 'https://evil.example' } })), false);
  const prevAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = 'https://tapmi-lockd.in';
  try {
    const proxied = new Request('http://127.0.0.1:3000/api/auth/student/google', {
      headers: { origin: 'https://tapmi-lockd.in', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'tapmi-lockd.in' },
    });
    assert.equal(effectiveOrigin(proxied), 'https://tapmi-lockd.in');
    assert.equal(sameOrigin(proxied), true);
    const spoofed = new Request('http://127.0.0.1:3000/api/auth/student/google', {
      headers: { origin: 'https://evil.example', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'evil.example' },
    });
    assert.equal(effectiveOrigin(spoofed), 'http://127.0.0.1:3000');
    assert.equal(sameOrigin(spoofed), false);
  } finally {
    if (prevAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = prevAppUrl;
  }
});

test('five attempts per fifteen minutes, then retry-after; window and reset recover', () => {
  const limiter = createLoginLimiter();
  for (let attempt = 0; attempt < 5; attempt++) assert.equal(limiter.attempt(1000), 0);
  assert.equal(limiter.attempt(1000), 900);
  assert.equal(limiter.attempt(901000), 0);
  limiter.reset();
  assert.equal(limiter.attempt(901000), 0);
});
