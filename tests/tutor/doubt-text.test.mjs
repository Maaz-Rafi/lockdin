import test from 'node:test';
import assert from 'node:assert/strict';
import { closestLines, MAX_DOUBT, readDoubtText } from '../../src/lib/tutor/doubt-text.mjs';
import { draftView, keepWhole } from '../../src/lib/guide/draft-view.mjs';

const answer = {
  same_as: 0, standalone: true, on_topic: true, needs_web: false,
  beats: [
    { say: 'Residence is where they live.', mood: 'talking' },
    { say: 'Descent is whose line the kids join. It says "through whom".', mood: 'pointing', show: { t: 'note', text: 'two {questions}' } },
    { say: 'So both can be true at once.', mood: 'happy' },
  ],
};
const raw = JSON.stringify(answer);

test('a finished doubt answer is read whole', () => {
  const read = readDoubtText(raw);
  assert.equal(read.whole, true);
  assert.equal(read.ready, true);
  assert.equal(read.standalone, true);
  assert.deepEqual(read.beats, answer.beats);
});

test('an answer that is still being written gives its finished lines only, at every point', () => {
  let most = 0;
  for (let i = 0; i <= raw.length; i += 1) {
    const read = readDoubtText(raw.slice(0, i));
    assert.ok(read.beats.length >= most, 'lines never disappear');
    read.beats.forEach((beat, at) => assert.deepEqual(beat, answer.beats[at], 'no half line'));
    if (read.ready && read.beats.length) assert.equal(read.sameAs, 0);
    most = read.beats.length;
  }
  assert.equal(most, 3);
});

test('an answer that was cut off keeps every line that was finished', () => {
  const read = readDoubtText(raw.slice(0, raw.indexOf('So both') + 4));
  assert.equal(read.whole, false);
  assert.equal(read.beats.length, 2);
  assert.equal(readDoubtText('').beats.length, 0);
  assert.equal(readDoubtText(null).ready, false);
});

test('without any AI the lines closest to the doubt are found', () => {
  const lines = ['Residence is where a couple lives.', 'Descent traces inheritance through a family line.', 'Bring your calculator.'];
  assert.equal(closestLines('who gets the inheritance in a descent line?', lines)[0].i, 1);
  assert.deepEqual(closestLines('football', lines), []);
  assert.ok(MAX_DOUBT >= 1500);
});

test('the live view of a Guide reply never gives away the check question or half a drawing', () => {
  const bite = '=== BITE: What money is ===\nMoney is trust.\n\nPeople accept it.\nCHECK: What is it?\nANSWER: Trust';
  for (let i = 0; i <= bite.length; i += 1) {
    const seen = draftView(bite.slice(0, i));
    assert.doesNotMatch(seen, /CHECK:|ANSWER|What is it|===|BITE/);
  }
  assert.match(draftView(bite), /What money is[\s\S]*People accept it\./);
  assert.doesNotMatch(draftView('Look:\n```svg\n<svg><path'), /svg/);
  assert.equal(draftView('So $$a^2 + '), 'So');
});

test('a Guide reply that was cut off ends at a full sentence or is not used', () => {
  const long = 'This is a full sentence about money. '.repeat(12) + 'And then it sto';
  assert.ok(keepWhole(long).endsWith('money.'));
  assert.equal(keepWhole('Too short. And th'), '');
});
