import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FULL_ANSWER, FULL_EXPLANATION } from '../../src/lib/ai/full-answer.mjs';
import { fieldSoFar } from '../../src/lib/guide/draft-view.mjs';
import { cleanBeats, MAX_SAY } from '../../src/lib/tutor/lesson.mjs';
import { isFullAnswer, MAX_DOUBT_BEATS, MAX_DOUBT_SAY } from '../../src/lib/tutor/doubt-text.mjs';
import { DOUBT_PROMPT } from '../../src/lib/tutor/prompts.mjs';
import { nextOutputReservation } from '../../src/lib/ai/openai-budget.mjs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('the shared rule asks for a full explanation and sets no maximum', () => {
  assert.match(FULL_ANSWER, /no limit on words, characters or sections/i);
  assert.match(FULL_ANSWER, /worked example/i);
  assert.match(FULL_EXPLANATION, /at least/);
  for (const text of [FULL_ANSWER, FULL_EXPLANATION, DOUBT_PROMPT]) {
    assert.doesNotMatch(text, /\bconcise\b|\bcrisp\b|at most \d+ words|2 to 4 (?:crisp )?sentences/i);
  }
});

test('every place Lockie explains something uses the rule', () => {
  for (const path of [
    'src/lib/guide/session-engine.ts', 'src/lib/guide/persona.mjs', 'src/lib/guide/site-assistant.ts',
    'src/lib/guide/explain-server.ts', 'src/lib/learning/ai.ts', 'src/lib/learning/community.ts',
  ]) assert.ok(read(path).split('FULL_ANSWER').length > 2, path);
  assert.doesNotMatch(read('src/lib/learning/community.ts'), /2-4 sentences/);
  assert.doesNotMatch(read('src/lib/hub/actions.ts'), /3-5 concise/);
});

test('a long doubt answer keeps every line, and an old short one is not handed out again', () => {
  const say = 'Descent tells you whose family line a child joins, and that is a different question from where they live. '.repeat(5).trim();
  assert.ok(say.length > MAX_SAY && say.length <= MAX_DOUBT_SAY);
  const beats = cleanBeats(Array.from({ length: MAX_DOUBT_BEATS }, () => ({ say, mood: 'talking' })), MAX_DOUBT_BEATS, MAX_DOUBT_SAY);
  assert.equal(beats.length, MAX_DOUBT_BEATS);
  assert.ok(beats.every((beat) => beat.say === say));
  assert.equal(isFullAnswer(beats), true);
  assert.equal(isFullAnswer([{ say: 'Residence is where they live.' }]), false);
});

test('an answer inside JSON can be read while it is written, and never shows half a code', () => {
  const answer = 'Price is \u20b950.\n\n**Why?** She said "wait" \\ then left.\n\n$\\frac{1}{2}$ of it.';
  const raw = JSON.stringify({ note: 'x', answer, actions: [] }).replace('\u20b9', '\\u20b9');
  let most = 0;
  for (let i = 0; i <= raw.length; i += 1) {
    const got = fieldSoFar(raw.slice(0, i), 'answer');
    assert.ok(answer.startsWith(got), `${i}: ${got}`);
    most = Math.max(most, got.length);
  }
  assert.equal(most, answer.length);
  assert.equal(fieldSoFar(raw, 'answer'), answer);
  assert.equal(fieldSoFar('{"other":"x"}', 'answer'), '');
});

test('a call over its cost ceiling gets smaller or moves to the cheaper model instead of failing', () => {
  let output = 16000;
  let steps = 0;
  for (let next = nextOutputReservation(output); next; next = nextOutputReservation(output)) { output = next; steps += 1; }
  assert.ok(output >= 900 && steps < 24);
  const gateway = read('src/lib/ai/gateway.ts');
  assert.match(gateway, /payload\.max_output_tokens=smaller/);
  assert.match(gateway, /takeLuna\(\)/);
});
