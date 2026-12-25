import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, utimes, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';

// The real server files, loaded without Next.js. Only the AI cost ledger is replaced.
const ledger = 'export const openCharge = (...a) => globalThis.openCharge(...a);';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
    if (specifier === './ledger') return { url: `data:text/javascript,${encodeURIComponent(ledger)}`, shortCircuit: true };
    if (specifier.startsWith('./') && !path.extname(specifier) && existsSync(new URL(`${specifier}.ts`, context.parentURL)))
      return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});

const folder = await mkdtemp(path.join(os.tmpdir(), 'tutor-voice-'));
process.env.TUTOR_CACHE_DIR = folder;
process.env.GOOGLE_TTS_API_KEY = 'test';
process.env.DEEPINFRA_API_KEY = 'test';
const { voiceFor, makeLine, doubtVoice } = await import('../../src/lib/tutor/voice.ts');
const { tidyDoubts } = await import('../../src/lib/tutor/cache.ts');
test.after(() => rm(folder, { recursive: true, force: true }));

const sound = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(800, 1)]);
const realFetch = globalThis.fetch;
let calls, book, mode, room;
const db = {
  rpc: async (name, args) => {
    if (name === 'tutor_google_doubt_room') return { data: room, error: null };
    if (args.p_chars > 0 && !book.open) return { data: false, error: null };
    book.chars += args.p_chars;
    return { data: true, error: null };
  },
};
const payer = { shared: 'test' };
beforeEach(() => {
  calls = []; book = { open: true, chars: 0 }; mode = { google: 200, puck: 200 }; room = 10000;
  for (const key of Object.keys(globalThis.lockieVoiceTrouble)) delete globalThis.lockieVoiceTrouble[key];
  globalThis.openCharge = async () => async () => {};
  globalThis.fetch = async (url, init) => {
    const who = String(url).includes('googleapis.com') ? 'google' : 'puck';
    calls.push({ who, url: String(url), init, body: JSON.parse(init.body) });
    if (mode[who] === 'timeout') throw new DOMException('late', 'TimeoutError');
    if (mode[who] !== 200) return new Response('{"error":"no"}', { status: mode[who], headers: { 'content-type': 'application/json' } });
    return who === 'google' ? Response.json({ audioContent: sound.toString('base64') }) : new Response(sound, { headers: { 'content-type': 'audio/mpeg' } });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });
const who = () => calls.map((call) => call.who).join(',');

test('Google speaks first, every character is counted, and a repeat is free', async () => {
  const line = 'First line of the lesson.';
  assert.ok(await voiceFor(db, line, { payer, use: 'chapter' }));
  assert.equal(who(), 'google');
  assert.equal(book.chars, line.length);
  assert.deepEqual(calls[0].body.voice, { languageCode: 'en-IN', name: 'en-IN-Chirp3-HD-Puck' });
  assert.ok(await voiceFor(db, line, { payer, use: 'chapter' }));
  assert.equal(calls.length, 1);
});

test('no free characters left means Google is never contacted', async () => {
  book.open = false;
  assert.ok(await voiceFor(db, 'A line after the limit.', { payer, use: 'chapter' }));
  assert.equal(who(), 'puck');
});

test('without a working counter Google is not used', async () => {
  const broken = { rpc: async () => ({ data: null, error: { code: 'X' } }) };
  assert.ok(await voiceFor(broken, 'Counter is down here.', { payer, use: 'chapter' }));
  assert.equal(who(), 'puck');
});

test('a refusal is given back, an unclear timeout stays counted, and DeepInfra takes over', async () => {
  mode.google = 503;
  assert.ok(await voiceFor(db, 'Google is down for this one.', { payer, use: 'doubt' }));
  assert.equal(who(), 'google,puck');
  assert.equal(book.chars, 0);
  // It rests for a moment instead of making the next student wait for it again.
  assert.ok(await voiceFor(db, 'Next line right after.', { payer, use: 'doubt' }));
  assert.equal(who(), 'google,puck,puck');
  delete globalThis.lockieVoiceTrouble.google;
  mode.google = 'timeout';
  const late = 'Google never answered this.';
  assert.ok(await voiceFor(db, late, { payer, use: 'doubt' }));
  assert.equal(book.chars, late.length);
});

test('both voices failing gives captions, not an error', async () => {
  mode = { google: 403, puck: 402 };
  assert.equal(await voiceFor(db, 'Nobody can say this.', { payer, use: 'chapter' }), null);
});

test('ten students at the same new line make one request', async () => {
  const all = await Promise.all(Array.from({ length: 10 }, () => makeLine(db, 'Same line for everyone.', 'google', { payer, use: 'chapter' })));
  assert.ok(all.every((made) => made.audio));
  assert.equal(calls.length, 1);
});

test('a doubt keeps one voice: the chapter’s own while there is room for all of it', async () => {
  const lines = ['x'.repeat(300), 'y'.repeat(300)];
  assert.equal(await doubtVoice(db, 'google', lines), 'google');
  room = 500;
  assert.equal(await doubtVoice(db, 'google', lines), 'puck');
  room = 10000;
  assert.equal(await doubtVoice(db, 'puck', lines), 'puck');
});

test('only old doubt voices are cleaned up, never chapters', async () => {
  const file = async (name, days) => {
    await mkdir(path.join(folder, name.slice(0, 2)), { recursive: true });
    const target = path.join(folder, name.slice(0, 2), name);
    await writeFile(target, sound);
    const at = new Date(Date.now() - days * 86400000);
    await utimes(target, at, at);
  };
  await file(`d-${'a'.repeat(40)}.mp3`, 31);
  await file(`d-${'b'.repeat(40)}.mp3`, 2);
  await file(`v-${'c'.repeat(40)}.mp3`, 400);
  await tidyDoubts(Date.now(), true);
  const left = [...(await readdir(path.join(folder, 'd-'))), ...(await readdir(path.join(folder, 'v-')))];
  assert.ok(!left.includes(`d-${'a'.repeat(40)}.mp3`));
  assert.ok(left.includes(`d-${'b'.repeat(40)}.mp3`) && left.includes(`v-${'c'.repeat(40)}.mp3`));
  process.env.TUTOR_DOUBT_AUDIO_GB = '0.000000001';
  await tidyDoubts(Date.now(), true);
  delete process.env.TUTOR_DOUBT_AUDIO_GB;
  assert.equal((await readdir(path.join(folder, 'd-'))).length, 0);
});
