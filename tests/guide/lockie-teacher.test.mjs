import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  bitesFromNotes,
  nextRescueStep,
  parseLessonBites,
  RESCUE_STEPS,
  scoreByTopic,
  weakItems,
} from '../../src/lib/guide/lesson-bites.mjs';
import { parseModelJson, salvageJsonArray } from '../../src/lib/guide/model-json.mjs';
import { publicSessionPayload } from '../../src/lib/guide/session-public.mjs';
import { cleanCards, reviewCard } from '../../src/lib/guide/study-cards.mjs';
import { coverEveryTopic, gradeSessionQuestion } from '../../src/lib/guide/session-machine.mjs';
import { applyEmojiLevel, pickLine, soundsInCrisis, soundsStressed } from '../../src/lib/guide/lockie-voice.mjs';
import { estimateReserveInput, isTransientBudgetBlock, nextOutputReservation } from '../../src/lib/ai/openai-budget.mjs';

const LESSON = `=== BITE: What it means
Everything a shop owns came from somewhere, either borrowed or its own.
CHECK: You borrow Rs 100. What is it?
A) An asset
B) A liability
C) A profit
ANSWER: B
WHY: You owe it back.
=== BITE: The rule
Assets always equal liabilities plus capital, like a balanced seesaw.
CHECK: Broken check with one option
A) Only one
ANSWER: C
WHY: nope`;

test('a lesson becomes small bites, each with its own check', () => {
  const bites = parseLessonBites(LESSON);
  assert.deepEqual(bites.map((b) => b.title), ['What it means', 'The rule']);
  assert.deepEqual(bites[0].check, {
    question: 'You borrow Rs 100. What is it?',
    options: ['An asset', 'A liability', 'A profit'],
    correctIndex: 1,
    why: 'You owe it back.',
  });
  assert.equal(bites[1].check, null, 'a check whose answer is not one of its options must be dropped');
  assert.ok(!bites[0].body.includes('ANSWER'), 'the answer never leaks into the teaching text');
});

test('a reply without the bite format still teaches, and an empty one gives no bites', () => {
  assert.equal(parseLessonBites('Just a plain explanation of the topic, nothing fancy.', 'Topic').length, 1);
  assert.deepEqual(parseLessonBites(''), []);
});

test('with AI off, bites come from the notes that match the topic', () => {
  const bites = bitesFromNotes({
    topicTitle: 'Accrual Concept',
    passages: ['Source (Unit 1.pdf, p. 3):\nThe accrual concept records income when it is earned, not when cash arrives.'],
  });
  assert.match(bites[0].body, /records income when it is earned/);
  assert.match(bites[0].body, /Unit 1\.pdf/);
});

test('topics left blank count as unknown, and only known ones are skipped', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(weakItems({ items, ratings: { a: 'got_it', b: 'shaky' } }).map((i) => i.id), ['b', 'c']);
});

test('a stuck student gets a different kind of help every time', () => {
  const used = [];
  for (let i = 0; i < RESCUE_STEPS.length; i += 1) used.push(nextRescueStep(used));
  assert.equal(new Set(used).size, RESCUE_STEPS.length);
});

test('one strong topic cannot hide a weak one', () => {
  const rows = scoreByTopic([
    { topicId: 'a', title: 'A', correct: true },
    { topicId: 'a', title: 'A', correct: true },
    { topicId: 'b', title: 'B', correct: false },
  ]);
  assert.deepEqual(rows.map((r) => r.scorePct), [100, 0]);
});

test('LaTeX written with single backslashes survives JSON parsing', () => {
  const parsed = parseModelJson(String.raw`{"a":"$\frac{1}{2} \times \beta$","b":"line\nbreak"}`);
  assert.equal(parsed.a, String.raw`$\frac{1}{2} \times \beta$`);
  assert.equal(parsed.b, 'line\nbreak');
});

test('a quiz cut off half way keeps its finished questions', () => {
  assert.deepEqual(salvageJsonArray('{"questions":[{"q":"one"},{"q":"two"},{"q":"thr', 'questions'), [{ q: 'one' }, { q: 'two' }]);
});

test('answers never reach the browser before the student has answered', () => {
  const question = { questionId: 'q1', prompt: 'Pick', options: ['x', 'y'], correctIndex: 1, explanation: 'SECRET', hintLadder: ['SECRET'] };
  const out = publicSessionPayload({
    session: {
      state: {
        activeCheck: { questions: [question], currentIndex: 0, results: [] },
        lesson: { bites: [{ title: 'T', body: 'SECRET', check: { correctIndex: 1, why: 'SECRET' } }], index: 0 },
      },
    },
    turns: [{ cards: [{ type: 'question', data: question }, { type: 'quick_check', data: { ...question, why: 'SECRET' } }] }],
  });
  const text = JSON.stringify(out);
  assert.ok(!text.includes('SECRET') && !text.includes('correctIndex'), text);
  assert.equal(out.session.state.activeCheck.questionId, 'q1');
  assert.equal(out.turns[0].cards[0].data.hintCount, 1);
});

test('a card you know comes back later each time, and one you forget comes back now', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const days = (r) => (Date.parse(r.nextReviewAt) - now.getTime()) / 86_400_000;
  let box = 1;
  const gaps = [];
  for (let i = 0; i < 5; i += 1) {
    const next = reviewCard(box, true, now);
    gaps.push(days(next));
    box = next.box;
  }
  assert.deepEqual(gaps, [1, 3, 7, 16, 16]);
  assert.deepEqual(reviewCard(5, false, now), { box: 1, nextReviewAt: now.toISOString() });
});

test('saved cards are trimmed, de-duplicated and limited', () => {
  assert.deepEqual(cleanCards([{ front: ' Q1 ', back: ' A1 ' }, { front: 'q1', back: 'again' }, { front: '', back: 'x' }, null]), [
    { front: 'Q1', back: 'A1' },
  ]);
  assert.equal(cleanCards(Array.from({ length: 40 }, (_, i) => ({ front: `Q${i}`, back: 'Answer' }))).length, 12);
});

test('an answer that is not one of the options is "try again", not "wrong"', () => {
  const question = { answerType: 'mcq', options: ['a', 'b'], correctIndex: 1 };
  assert.equal(gradeSessionQuestion({ question, studentAnswer: 7 }).valid, false);
  assert.equal(gradeSessionQuestion({ question, studentAnswer: 'banana' }).valid, false);
  assert.deepEqual(
    [gradeSessionQuestion({ question, studentAnswer: 1 }).correct, gradeSessionQuestion({ question, studentAnswer: '0' }).correct],
    [true, false],
  );
});

test('jokes stop when a student is stressed or in danger', () => {
  assert.ok(soundsStressed('I am so stressed, I give up'));
  assert.ok(!soundsStressed('what is a liability'));
  assert.ok(soundsInCrisis('I want to kill myself'));
  assert.ok(!soundsInCrisis('this chapter is killing me lol'));
  assert.equal(pickLine('correct', 'x'), pickLine('correct', 'x'));
  assert.equal(applyEmojiLevel('W answer 🏆', 'none'), 'W answer');
});

test('reservations are never below real usage and shrink only to a useful size', () => {
  assert.ok(estimateReserveInput('a'.repeat(4000)) >= 2000);
  assert.ok(estimateReserveInput('x', true) > 16000);
  assert.equal(nextOutputReservation(4000), 3000);
  assert.equal(nextOutputReservation(1000), null);
  assert.equal(isTransientBudgetBlock({ spentInr: 1, spendCapInr: 15 }), true);
  assert.equal(isTransientBudgetBlock({ spentInr: 15, spendCapInr: 15 }), false);
  assert.equal(isTransientBudgetBlock(null), false);
});

test('students can only ever reach their own cards', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20261226000001_study_cards_and_lesson_cache.sql', import.meta.url), 'utf8');
  assert.match(sql, /ALTER TABLE public\.student_study_cards ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /USING \(\(SELECT auth\.uid\(\)\) = user_id\)\s*WITH CHECK \(\(SELECT auth\.uid\(\)\) = user_id\)/);
  const server = readFileSync(new URL('../../src/lib/guide/study-cards-server.ts', import.meta.url), 'utf8');
  assert.equal(server.match(/\.eq\('user_id', studentId\)/g).length, 5, 'every query must be limited to the signed-in student');
});

test('a quiz always asks about every topic that was taught', () => {
  const topics = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const makeQuestion = (t) => ({ topicId: t.id, repeat: true });
  const ids = (questions, limit) => coverEveryTopic({ questions, topics, limit, makeQuestion }).map((q) => q.topicId);

  assert.deepEqual(ids([{ topicId: 'b' }, { topicId: 'c' }], 5), ['b', 'c', 'a']);
  assert.deepEqual(ids([], 5), ['a', 'b', 'c']);
  // A full quiz swaps out a second question on the same topic, never a topic's only one.
  assert.deepEqual(ids([{ topicId: 'b' }, { topicId: 'b' }, { topicId: 'c' }], 3), ['b', 'c', 'a']);
  assert.deepEqual(ids([{ topicId: 'b' }, { topicId: null }, { topicId: 'c' }], 3), ['b', 'c', 'a']);
  assert.deepEqual(ids([{ topicId: 'a' }, { topicId: 'b' }, { topicId: 'c' }], 3), ['a', 'b', 'c']);
});
