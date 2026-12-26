import assert from 'node:assert/strict';
import test from 'node:test';
import { bestKey, envValue, googleRefusal, keyProblem, readKey } from '../../src/lib/tutor/google-key.mjs';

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

test('other things people paste are named', () => {
  for (const [key, word] of [['PASTE_YOUR_KEY_HERE', 'example text'], ['AIza••••••••', 'Part of it'], ['••••••••••••', 'Show key'], ['2f1c0a9e-1111-4222-8333-123456789abc', 'ID of a key']]) assert.ok(keyProblem(readKey(key)).includes(word), `${key}: ${keyProblem(readKey(key))}`);
  const said = keyProblem('zq81hiddenpart');
  assert.ok(said.includes('"zq8"') && said.includes('14 characters') && !said.includes('hidden'));
});

test('an edited settings file beats the old copy a restart keeps, and a real key beats a broken one', () => {
  const file = `A=1\nGOOGLE_TTS_API_KEY=old\n#GOOGLE_TTS_API_KEY=no\nMY_GOOGLE_TTS_API_KEY=no\n GOOGLE_TTS_API_KEY = "${good}"\r\n`;
  assert.equal(readKey(envValue(file, 'GOOGLE_TTS_API_KEY')), good);
  assert.equal(envValue('', 'GOOGLE_TTS_API_KEY'), '');
  assert.equal(bestKey([undefined, 'broken', good]), good);
  assert.equal(bestKey(['', 'broken', 'also broken']), 'broken');
  assert.equal(bestKey([]), '');
});
