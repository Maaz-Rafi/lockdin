import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { cleanName, codeFingerprint, fingerprint, hideEmail, isToken, nameFrom, newCode, newToken, passwordProblem, readCollegeEmail, seal, unseal } from '../../src/lib/auth/college.mjs';
import { doorMail, mailProblem, mailStory } from '../../src/lib/auth/mail-text.mjs';

test('only TAPMI Bengaluru student emails are read', () => {
  assert.deepEqual(readCollegeEmail(' Aarav.TAPMIBLR2026@Learner.Manipal.edu '), { email: 'aarav.tapmiblr2026@learner.manipal.edu', first: 'aarav', year: '2026' });
  assert.equal(readCollegeEmail('aarav1.tapmiblr2027').email, 'aarav1.tapmiblr2027@learner.manipal.edu');
  for (const bad of ['aarav@gmail.com', 'aarav.mitblr2026@learner.manipal.edu', 'aarav.tapmiblr2026@manipal.edu', 'aarav.tapmiblr2026@learner.manipal.edu.evil.com', 'aarav.tapmiblr2026@evil.com',
    'aarav.tapmiblr26@learner.manipal.edu', '.tapmiblr2026@learner.manipal.edu', 'a@b.tapmiblr2026@learner.manipal.edu', 'aarav+1.tapmiblr2026@learner.manipal.edu', 'aarav.tapmiblr2026@learner.manipal.edu\nbcc: x', '', null, {}, 'a'.repeat(300)])
    assert.equal(readCollegeEmail(bad), null, String(bad));
});

test('the database uses the same email rule', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20270103000001_college_login.sql', import.meta.url), 'utf8');
  assert.match(sql, /\^\[a-z0-9\]\[a-z0-9\._-\]\{0,60\}\\\.tapmiblr20\[0-9\]\{2\}@learner\\\.manipal\\\.edu\$/);
  assert.doesNotMatch(sql, /GRANT[^;]+TO (anon|authenticated)/);
});

test('names stay names', () => {
  assert.equal(nameFrom('aarav1'), 'Aarav');
  assert.equal(nameFrom('diya.r'), 'Diya R');
  assert.equal(cleanName('  Anaïs   D’Souza '), 'Anaïs D’Souza');
  for (const bad of ['A', '<b>Hi</b>', 'https://evil.example', '1234', null, 'x'.repeat(61)]) assert.equal(cleanName(bad), null);
});

test('weak passwords are refused', () => {
  assert.equal(passwordProblem('samosa-party-9'), '');
  for (const bad of ['short', '12345678', 'aaaaaaaaaa', 'Password123', 'x1'.repeat(40), undefined]) assert.notEqual(passwordProblem(bad), '');
  assert.notEqual(passwordProblem('aarav.tapmiblr2026', 'aarav.tapmiblr2026@learner.manipal.edu'), '');
});

test('links and codes are random, and a password opens only in its own browser', () => {
  const browser = newToken();
  assert.ok(isToken(browser) && newToken() !== browser);
  assert.equal(isToken('../x'), false);
  assert.match(newCode(), /^\d{6}$/);
  assert.match(fingerprint(browser), /^[a-f0-9]{64}$/);
  assert.notEqual(codeFingerprint('123456', browser), codeFingerprint('123456', newToken()));
  const sealed = seal('samosa-party-9', browser);
  assert.equal(sealed.includes('samosa'), false);
  assert.equal(unseal(sealed, browser), 'samosa-party-9');
  assert.equal(unseal(sealed, newToken()), null);
  assert.equal(unseal('broken', browser), null);
  assert.equal(hideEmail('aarav@gmail.com'), 'aa***@gmail.com');
});

test('the mail holds the link and code, and typed text cannot become HTML', () => {
  const mail = doorMail({ kind: 'signup', name: '<img src=x>', link: 'https://tapmi-lockd.in/verify/abc', code: '012345' });
  assert.ok(mail.html.includes('https://tapmi-lockd.in/verify/abc') && mail.html.includes('012345') && mail.text.includes('012345'));
  assert.equal(mail.html.includes('<img'), false);
  assert.ok(doorMail({ kind: 'move', name: 'A', link: 'x', code: '1', from: 'aa***@gmail.com' }).text.includes('aa***@gmail.com'));
});

test('Brevo problems come with the next step', () => {
  assert.match(mailProblem(401, { code: 'unauthorized', message: 'We have detected you are using an unrecognised IP address 10.1.2.3' }), /10\.1\.2\.3.*Authorised IPs/);
  assert.match(mailProblem(401, { code: 'unauthorized', message: 'Key not found' }), /API key/);
  assert.match(mailProblem(402, { code: 'not_enough_credits' }), /tomorrow/);
  assert.match(mailProblem(400, { message: 'Sender is not valid' }), /Authenticated/);
  assert.match(mailProblem(403, { code: 'permission_denied' }), /restricted access.*Transactional emails/);
  assert.match(mailProblem(403, { code: 'permission_denied', message: 'Unable to send email. Your SMTP account is not yet activated.' }), /key is fine.*activate transactional/);
  assert.match(mailProblem(403, { code: 'permission_denied' }, false), /key is fine.*activate transactional/);
  assert.match(mailProblem(403, { code: 'permission_denied', message: 'No access' }, true), /No access.*it is the key/);
  assert.match(mailProblem(0, null), /did not answer/);
});

test('the log of a mail is told in plain words, newest mail first', () => {
  const log = (...names) => names.map((event, i) => ({ event, messageId: 'new', date: `2026-12-28T10:0${i}:00`, reason: event === 'requests' || event === 'delivered' ? '' : 'the reason' }));
  const old = { event: 'delivered', messageId: 'old', date: '2026-12-27T10:00:00' };
  assert.match(mailStory([]).note, /nothing in its log/);
  assert.match(mailStory([old, ...log('requests')]).note, /not answered yet/);
  assert.match(mailStory([old, ...log('requests', 'error')]).note, /never sent it out.*the reason/);
  assert.match(mailStory(log('requests', 'deferred')).note, /wait.*the reason/);
  assert.match(mailStory(log('requests', 'deferred', 'hardBounces')).note, /refused.*the reason.*Blocked contacts/);
  assert.match(mailStory(log('requests', 'deferred', 'delivered')).note, /took it.*quarantine/);
  assert.match(mailStory(log('requests', 'deferred', 'delivered')).note, /2 minutes after Brevo got it.*wait and try again/);
  assert.match(mailStory(log('requests', 'delivered')).note, /60 seconds after/);
  assert.equal(mailStory(log('requests', 'delivered', 'opened')).ok, true);
});

test('no database function updates or deletes a whole table, because Supabase refuses that', () => {
  const folder = new URL('../../supabase/migrations/', import.meta.url);
  // Repaired by 20270105000001_switches_work.sql.
  const repaired = { '20261114221640_premium_memberships.sql': 2, '20270103000001_college_login.sql': 1,
    // The text it searches for and repairs.
    '20270105000001_switches_work.sql': 1 };
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.sql'))) {
    const sql = readFileSync(new URL(name, folder), 'utf8').replace(/--[^\n]*/g, '');
    const bare = [...sql.matchAll(/\b(?:UPDATE\s+[\w."]+(?:\s+(?:AS\s+)?\w+)?\s+SET\b|DELETE\s+FROM\s+[\w."]+)[^;]*;/gi)].filter(([text]) => !/\bWHERE\b/i.test(text));
    assert.equal(bare.length, repaired[name] ?? 0, `${name}: ${bare.map(([text]) => text.slice(0, 120)).join(' | ')}`);
  }
});
