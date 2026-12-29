import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { BLOCK, hearAll, lessRoom, MAX_LISTEN, oddness, parts, RATE } from '../../src/lib/tutor/pocket.mjs';
import { listeningPart, tidyLine } from '../../src/lib/tutor/recording.mjs';
import { numberWords, sayNumbers } from '../../src/lib/tutor/say-numbers.mjs';

const guard = `export class LearningError extends Error { constructor(status, message) { super(message); this.status = status; } }`;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
    if (specifier === './ledger') return { url: 'data:text/javascript,export const openCharge = async () => async () => {};', shortCircuit: true };
    if (specifier === '@/lib/learning/server') return { url: `data:text/javascript,${encodeURIComponent(guard)}`, shortCircuit: true };
    if (specifier.startsWith('./') && !path.extname(specifier) && existsSync(new URL(`${specifier}.ts`, context.parentURL))) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const folder = await mkdtemp(path.join(os.tmpdir(), 'lockie-voice-'));
process.env.LOCKIE_VOICE_DIR = path.join(folder, 'own');
process.env.TUTOR_CACHE_DIR = path.join(folder, 'cache');
process.env.GOOGLE_TTS_API_KEY = 'test';
process.env.DEEPINFRA_API_KEY = 'test';
const clone = await import('../../src/lib/tutor/clone.ts');
const voice = await import('../../src/lib/tutor/voice.ts');
test.after(() => rm(folder, { recursive: true, force: true }));

const lesson = { beats: [{ say: 'Assets are what you own.', marks: [] }, { say: 'It is ₹1,25,000, bestie.', marks: [] }], quiz: [] };
const db = { from: (table) => {
  const rows = table === 'tutor_chapters' ? [{ unit_id: 'u1', live_version: 2, units: { name: 'Basics', unit_number: 1, subjects: { name: 'Accounting' } } }] : [{ lesson }];
  const query = { select: () => query, not: () => query, eq: () => query, order: () => query, then: (done) => done({ data: rows, error: null }) };
  return query;
} };
function wav(seconds, rate = 24000) {
  const data = Buffer.alloc(44 + seconds * 48000);
  data.write('RIFF', 0); data.write('WAVE', 8); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24);
  return data;
}
const mp3 = Buffer.concat([Buffer.from([0xff, 0xf3, 0x84, 0xc4]), Buffer.alloc(900, 5)]);

test('big numbers are written out the Indian way, years and small numbers stay', () => {
  assert.equal(numberWords(125000), 'one lakh twenty five thousand');
  assert.equal(sayNumbers('It is 1,25,000 rupees.'), 'It is one lakh twenty five thousand rupees.');
  assert.equal(sayNumbers('In 2026, 12.5 percent of 50,000 is 6,250.'), 'In 2026, 12.5 percent of fifty thousand is six thousand two hundred fifty.');
  assert.equal(sayNumbers('1,00,00,000 and 3 apples'), 'one crore and 3 apples');
});

/** Bursts of a tone, like sentences, with a pause after each one. */
const talk = (seconds, on = 2.5, off = 0.5) => Float32Array.from({ length: seconds * RATE }, (_, i) => ((i / RATE) % (on + off) < on ? 0.3 * Math.sin(i / 9) : 0));

test('the model hears whole blocks that end in a pause, never half a word', () => {
  const { part } = listeningPart(talk(40));
  assert.equal(part.length % BLOCK, 0);
  assert.ok(part.length <= MAX_LISTEN * RATE && part.length > 15 * RATE);
  assert.ok(part.slice(-RATE * 0.25).every((value) => value === 0));
  assert.ok(listeningPart(talk(12)).part.length > 11 * RATE);
  assert.match(listeningPart(talk(5)).problem, /too short/);
  assert.match(listeningPart(new Float32Array(20 * RATE)).problem, /hardly hear/);
  assert.match(listeningPart(talk(40, 100, 0)).problem, /noise|pause/);
});

test('every line gets the same loudness and no silence around it', () => {
  const line = new Float32Array(3 * RATE);
  for (let i = RATE; i < 2 * RATE; i++) line[i] = 0.05 * Math.sin(i / 9);
  const quiet = tidyLine(line);
  const loud = tidyLine(line.map((value) => value * 8));
  assert.ok(quiet.length < 1.4 * RATE);
  assert.ok(Math.abs(Math.max(...quiet) - Math.max(...loud)) < 0.01);
  assert.equal(tidyLine(new Float32Array(RATE)), null);
});

test('a cut off or endless line is noticed, and an unknown model is refused', () => {
  const text = 'Working capital is current assets minus current liabilities.';
  assert.equal(oddness(text, 3.5), 0);
  assert.ok(oddness(text, 1) > 0 && oddness(text, 15) > 0);
  assert.deepEqual(parts('One short line.').length, 1);
  assert.throws(() => hearAll(new Uint8Array(50), 1920), /voice-model/);
  assert.throws(() => lessRoom(new Uint8Array(50)), /voice-model/);
});

test('a topic changes to the cloned voice only when every line of it is there', async () => {
  assert.equal(clone.cloneOf(lesson), null);
  await assert.rejects(clone.missingLines(db, 'u1'), { status: 409 });
  for (const bad of [Buffer.from('nope'), wav(3), wav(30), wav(12, 44100)]) await assert.rejects(clone.saveRecording(bad), { status: 400 });
  const state = await clone.saveRecording(wav(12));
  const todo = await clone.missingLines(db, 'u1');
  assert.equal(todo.voice, state.id);
  assert.ok(todo.lines.some((line) => line.words.includes('Assets are what you own')));
  for (const [i, line] of todo.lines.entries()) {
    assert.equal(clone.cloneOf(lesson), null, `mixed after ${i} lines`);
    await clone.saveLine(state.id, line.key, mp3);
  }
  assert.equal(clone.cloneOf(lesson), `own-${state.id}`);
  assert.deepEqual(await clone.cloneLine(lesson, lesson.beats[0].say), mp3);
  assert.deepEqual((await clone.missingLines(db, 'u1')).lines, []);
  const [chapter] = (await clone.cloneOverview(db)).chapters;
  assert.equal(chapter.have, chapter.total);

  // One changed line: back to the other voice until it is made.
  const edited = { ...lesson, beats: [lesson.beats[0], { say: 'A new sentence.', marks: [] }] };
  assert.equal(clone.cloneOf(edited), null);
  assert.equal(await clone.cloneLine(edited, edited.beats[0].say), null);

  // Switched off, and remembered after a restart.
  await clone.switchClone(false);
  assert.equal(clone.cloneOf(lesson), null);
  await clone.switchClone(true);
  delete globalThis.lockieClone;
  assert.equal(clone.cloneOf(lesson), `own-${state.id}`);

  // A new recording starts from nothing, and late lines of the old one are refused.
  const next = await clone.saveRecording(wav(12));
  assert.equal(clone.cloneOf(lesson), null);
  assert.equal((await clone.missingLines(db, 'u1')).lines.length, todo.lines.length);
  await assert.rejects(clone.saveLine(state.id, todo.lines[0].key, mp3), { status: 409 });
  for (const [key, data] of [['../../voice', mp3], [todo.lines[0].key, Buffer.alloc(900)]]) await assert.rejects(clone.saveLine(next.id, key, data), { status: 400 });
});

test('with the cloned voice on, nothing is ever sent to the paid voice', async () => {
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => { asked.push(String(url)); return new Response('{}', { status: 500 }); };
  try {
    const book = { rpc: async () => ({ data: false, error: null }) };
    await voice.voiceFor(book, 'A line nobody has made.', { payer: { shared: 'x' }, use: 'chapter' }).catch(() => {});
    assert.deepEqual(asked, []);
    assert.deepEqual(voice.readyVoices(), ['google']);
    await clone.forgetClone();
    assert.deepEqual(voice.readyVoices(), ['google', 'puck']);
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(await readdir(process.env.LOCKIE_VOICE_DIR), []);
});

test('only known files can be asked for', () => {
  for (const name of ['recording', '../voice.json', 'toString', 'encoder']) assert.throws(() => clone.cloneFile(name), { status: 404 });
});
