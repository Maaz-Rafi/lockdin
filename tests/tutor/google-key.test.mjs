import assert from 'node:assert/strict';
import test from 'node:test';
import { googleRefusal, keyProblem, readKey } from '../../src/lib/tutor/google-key.mjs';

const good = `AIza${'Sy0-_aB'.repeat(5)}`;

test('a good key survives every common way of pasting it badly', () => {
  assert.equal(good.length, 39);
  for (const pasted of [good, ` ${good}\r\n`, `"${good}"`, `'${good}'`, `\u200b${good}\ufeff`, `\u001b[200~${good}\u001b[201~`, `GOOGLE_TTS_API_KEY=${good}`, `${good}${good}`, `${good} # voice`, `${good.slice(0, 20)}\n${good.slice(20)}`])
    assert.equal(readKey(pasted), good, JSON.stringify(pasted));
  assert.equal(keyProblem(good), '');
  assert.equal(readKey(undefined), '');
});

test('a wrong kind of key is named, and the key is never repeated back', () => {
  for (const [key, word] of [[good.slice(0, 30), '30 characters'], ['AQ.Ab8RN6Jsecretsecretsecret', 'service account'], ['GOCSPX-secretsecret', 'client secret'], ['12-secret.apps.googleusercontent.com', 'client ID'], ['{"private_key":"secret"}', 'service account file'], ['sk-proj-secret', 'OpenAI'], ['whatever', 'not a Google API key']]) {
    const said = keyProblem(readKey(key));
    assert.ok(said.includes(word), `${key}: ${said}`);
    assert.ok(!said.includes('secret') || word === 'client secret');
  }
});

const reply = (reason, message = 'no') => JSON.stringify({ error: { message, details: [{ reason }] } });
test('Google’s own reason reaches Admin', () => {
  assert.match(googleRefusal(400, reply('API_KEY_INVALID'), good).note, /not know this key/);
  assert.match(googleRefusal(400, reply('API_KEY_INVALID'), good.slice(0, 25)).note, /25 characters/);
  assert.match(googleRefusal(401, reply('CREDENTIALS_MISSING'), 'AQ.x').note, /AQ\./);
  assert.match(googleRefusal(403, reply('SERVICE_DISABLED'), good).note, /not switched on/);
  assert.match(googleRefusal(403, reply('API_KEY_SERVICE_BLOCKED'), good).note, /other Google services/);
  assert.match(googleRefusal(403, reply('API_KEY_IP_ADDRESS_BLOCKED'), good).note, /IP/);
  assert.equal(googleRefusal(429, '', good).stop, false);
  assert.equal(googleRefusal(500, '<html>', good).note, 'Google answered with error 500');
  assert.ok(!googleRefusal(400, reply('OTHER', `Bad ${good}`), good).note.includes('AIza'));
});
