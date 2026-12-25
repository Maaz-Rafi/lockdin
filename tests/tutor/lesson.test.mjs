import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanBeats, cleanLesson, cleanShow, doubtKey, doubtOverlap, FIXED_LINES, lineText, looksPersonal, speakable } from '../../src/lib/tutor/lesson.mjs';
import { SKETCH_NAMES } from '../../src/lib/tutor/icons.mjs';
import { applyFixes, applyPunch, buildNotes, notesForTopic, parsePlan } from '../../src/lib/tutor/generate-helpers.mjs';
import { readFileSync } from 'node:fs';

const beat = (say, show) => ({ say, mood: 'talking', ...(show ? { show } : {}) });
const quiz = [{ q: 'Which one?', options: ['A thing', 'Another'], answer: 1, right: 'Yes.', wrong: { say: 'Not quite.' } }];
const lesson = () => cleanLesson({
  beats: [beat('Hook line here.', { t: 'title', text: 'Residence' }), beat('The Na of China do this, and 3 others.', { t: 'note', text: 'the **Na** people' }), beat('Third line, done.')],
  quiz,
});

test('a lesson must be teachable, and unknown board items are dropped', () => {
  assert.ok(lesson());
  assert.equal(cleanLesson({ beats: [beat('One')], quiz }), null);
  assert.equal(cleanLesson({ beats: [beat('a'), beat('b'), beat('c')], quiz }), null, 'nothing on the board');
  assert.equal(cleanShow({ t: 'script', text: 'x' }), null);
  assert.equal(cleanShow({ t: 'sketch', items: [{ icon: 'not-real', label: 'Hi' }] }).items[0].icon, 'idea');
});

test('a quiz question with a broken answer never reaches students', () => {
  for (const bad of [{ answer: 5 }, { answer: '1.5' }, { options: ['Same', 'same'] }, { options: ['Only one'] }])
    assert.equal(cleanLesson({ beats: lesson().beats, quiz: [{ ...quiz[0], ...bad }] }), null, JSON.stringify(bad));
});

test('a circle can only point at something already written', () => {
  const beats = cleanBeats([{ say: 'One', point: { beat: 0 } }, { say: 'Two', point: { beat: 0, style: 'underline' } }, { say: 'Three', point: { beat: 9 } }]);
  assert.deepEqual(beats.map((item) => item.point), [undefined, { beat: 0, style: 'underline' }, undefined]);
});

test('the voice reads words, not symbols or emojis', () => {
  assert.equal(speakable('**Rent** is ₹5,000 & 20% → more 😭'), 'Rent is 5,000 rupees and 20 percent to more');
});

test('the same doubt in other words shares an answer, a reversed or negated one does not', () => {
  assert.equal(doubtKey('What is matrilocal?'), doubtKey('hey can you please explain matrilocal'));
  assert.notEqual(doubtKey('Is patrilocal the same as patrilineal'), doubtKey('Is matrilocal the same as matrilineal'));
  assert.notEqual(doubtKey('does supply cause demand'), doubtKey('does demand cause supply'));
  assert.notEqual(doubtKey('Is it allowed'), doubtKey("Isn't it allowed"));
  assert.ok(doubtOverlap(doubtKey('Why do Khasi live with the wife family'), doubtKey('Why do Khasi couples live with wife family')) > 0.6);
});

test('personal doubts are answered but not shared', () => {
  assert.ok(looksPersonal('my marks were 12, how do I write this'));
  assert.ok(!looksPersonal('What is descent?'));
});

test('a voice reference can only name a line that exists', () => {
  assert.equal(lineText(lesson(), 'b1'), 'The Na of China do this, and 3 others.');
  assert.equal(lineText(lesson(), 'q0w'), 'Not quite.');
  for (const bad of ['b99', 'q0x', 'b1r', '../b1', '', null]) assert.equal(lineText(lesson(), bad), null, String(bad));
  assert.ok(Object.values(FIXED_LINES).every((line) => speakable(line) === line));
});

test('a funnier line is refused when a fact went missing', () => {
  const punch = (say) => applyPunch(lesson(), [{ n: 1, say }]).beats[1].say;
  assert.equal(punch('Plot twist, the Na of China do this, plus 3 others.'), 'Plot twist, the Na of China do this, plus 3 others.');
  for (const bad of ['Some folks in China do this, and 3 others.', 'The Na of China do this, and 4 others.', 'Lol.']) assert.equal(punch(bad), lesson().beats[1].say, bad);
});

test('fixes from the fact check land in the right place only', () => {
  const fixed = applyFixes(lesson(), [{ where: 'b2', field: 'say', value: 'Better.' }, { where: 'q0', field: 'answer', value: 0 }, { where: 'b77', field: 'say', value: 'x' }, { where: 'nope' }]);
  assert.equal(fixed.beats[2].say, 'Better.');
  assert.equal(fixed.quiz[0].answer, 0);
});

const source = (letter, pages) => ({ letter, title: letter, category: '', version: `v-${letter}`, pages });
test('every uploaded source is used, and long ones are shortened fairly', () => {
  const long = Array.from({ length: 40 }, (_, i) => ({ page: i + 1, text: `${letterText(i)} `.repeat(400) }));
  const notes = buildNotes([source('P', long), source('L', long), source('S', [{ page: 1, text: 'short but gold' }])]);
  for (const name of ["PROFESSOR'S NOTES", 'LOCKD.IN PREMIUM NOTES', 'SHORT NOTES', 'short but gold', '[P40]', '[L40]']) assert.ok(notes.text.includes(name), name);
  assert.ok(notes.text.length < 75000);
  assert.equal(notes.professorVersion, 'v-P');
  assert.deepEqual(buildNotes([source('L', [{ page: 2, text: 'tiny' }])]).visualPages, [], 'premium pages are never offered as slides');
});
const letterText = (i) => `point${i}`;

test('a topic only gets the pages it needs', () => {
  const pages = [{ page: 1, text: 'Welcome everyone' }, { page: 2, text: 'Matrilocal residence among the Khasi' }];
  const text = notesForTopic([source('P', pages)], { title: 'Matrilocal residence', covers: ['Khasi'], pages: ['P2'] });
  assert.ok(text.includes('[P2]') && !text.includes('Welcome'));
});

test('a plan without real topics is refused and duplicates are removed', () => {
  assert.equal(parsePlan({ topics: [{ title: 'Only one' }] }), null);
  assert.equal(parsePlan({ topics: [{ title: 'A one' }, { title: 'a one' }, { title: 'B two', pages: ['p3', 'X9'] }] }).length, 2);
});

test('every drawing the writer may name exists in the browser', () => {
  const drawn = readFileSync(new URL('../../src/components/tutor/sketches.ts', import.meta.url), 'utf8');
  for (const name of SKETCH_NAMES) assert.match(drawn, new RegExp(`\\b${name}: [A-Z]`), name);
});
