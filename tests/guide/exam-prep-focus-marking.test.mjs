import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPrep, examsWithSyllabus, isExamForSemester, markPrepTopic, nextPrepStep, pickExamEvent, pickMockTopics, prepProgress,
  resolveExamScope, scopeRules, startComeback,
} from '../../src/lib/guide/exam-scope.mjs';
import { coversFocus, focusTerms, isVagueAsk, looksLikeWrittenAnswer, notesCover, resolveFocus } from '../../src/lib/guide/ask-focus.mjs';
import { estimateMarking, isNonAnswer, maxMarksFor, readMarking } from '../../src/lib/guide/answer-marking.mjs';
import { scoreByTopic } from '../../src/lib/guide/lesson-bites.mjs';
import { publicSession } from '../../src/lib/guide/session-public.mjs';

const topics = [
  { id: 'w1', unit_id: 'u1', chapter_coverage: true },
  { id: 'a', unit_id: 'u1' },
  { id: 'b', unit_id: 'u1' },
  { id: 'c', unit_id: 'u2' },
  { id: 'c1', unit_id: 'u2', parent_topic_id: 'c' },
  { id: 'd', unit_id: 'u2' },
  { id: 'e', unit_id: 'u3' },
];

test('Mid-Sem never contains what only End-Sem has', () => {
  const mid = resolveExamScope({
    examType: 'mid_sem',
    topics,
    items: [{ topic_id: 'w1', included: true }, { topic_id: 'b', included: false }, { topic_id: 'c', included: true, note: 'only the first half' }],
  });
  assert.equal(mid.status, 'scoped');
  assert.deepEqual([...mid.topicIds].sort(), ['a', 'c', 'c1', 'w1']);
  assert.deepEqual([...mid.unitIds].sort(), ['u1', 'u2']);
  assert.equal(mid.notes.get('c'), 'only the first half');
});

test('an exam without a usable syllabus is reported, never guessed', () => {
  assert.equal(resolveExamScope({ examType: 'mid_sem', topics, items: [] }).status, 'missing');
  assert.equal(resolveExamScope({ examType: 'mid_sem', topics, items: [{ topic_id: 'gone', included: true }] }).status, 'missing');
  assert.equal(resolveExamScope({ examType: 'general', topics, items: [] }).status, 'all');
  assert.deepEqual(examsWithSyllabus(topics, { end_sem: [{ topic_id: 'e', included: true }], mid_sem: [] }), ['end_sem']);
});

test('an exam of another semester or batch is never picked', () => {
  const me = { semesterId: 's1', semesterNumber: 1 };
  assert.equal(isExamForSemester({ semester: 1, semester_id: 'other-batch' }, me), false);
  assert.equal(isExamForSemester({ semester: 2, semester_id: null }, me), false);
  const exams = [
    { id: 'x', name: 'End', exam_type: 'end_sem', semester: 2 },
    { id: 'y', name: 'Mid', exam_type: 'mid_sem', semester: 1 },
    { id: 'z', name: 'End', exam_type: 'end_sem', semester: 1 },
  ];
  assert.equal(pickExamEvent(exams, me, { examId: 'x', examType: 'end_sem' })?.id, 'z');
  assert.equal(pickExamEvent(exams, me, { examType: 'mid_sem' })?.id, 'y');
});

test('the tutor is told what is outside the exam', () => {
  const rules = scopeRules({ examType: 'mid_sem', subjectName: 'Anthropology', semesterName: 'Semester 1', outside: ['Kinship'] });
  assert.match(rules, /Mid-Sem/);
  assert.match(rules, /Semester 1/);
  assert.match(rules, /NOT IN THIS EXAM.*Kinship/);
  assert.doesNotMatch(scopeRules({ examType: 'general', subjectName: 'X', outside: ['Kinship'] }), /Kinship/);
});

const units = [{ id: 'u1' }, { id: 'u2' }];
const items = [
  { id: 'c', unitId: 'u2', sortOrder: 1 },
  { id: 'a', unitId: 'u1', sortOrder: 1 },
  { id: 'b', unitId: 'u1', sortOrder: 2 },
];

test('full prep walks every topic, tests chapters, comes back to weak ones, then mocks and ends', () => {
  let prep = createPrep(items, units, { fromZero: true });
  const seen = [];
  for (let i = 0; i < 30; i += 1) {
    const step = nextPrepStep(prep, items);
    seen.push(step.kind === 'topic' ? step.topicId : step.kind);
    if (step.kind === 'finish') break;
    if (step.kind === 'topic') prep = markPrepTopic(prep, step.topicId, !(step.topicId === 'b' && prep.round === 1));
    if (step.kind === 'chapter_test') prep = { ...prep, testedUnits: [...prep.testedUnits, step.unitId] };
    if (step.kind === 'comeback') prep = startComeback(prep, step.topicIds);
    if (step.kind === 'mock') prep = { ...prep, mockDone: true };
  }
  assert.deepEqual(seen, ['a', 'b', 'chapter_test', 'c', 'comeback', 'b', 'mock', 'finish']);
  assert.equal(prepProgress(prep, items).percent, 100);
});

test('full prep always ends, even for a student who fails everything', () => {
  let prep = createPrep(items, units, { fromZero: true });
  let steps = 0;
  for (; steps < 50; steps += 1) {
    const step = nextPrepStep(prep, items);
    if (step.kind === 'finish') break;
    if (step.kind === 'topic') prep = markPrepTopic(prep, step.topicId, false);
    if (step.kind === 'chapter_test') prep = { ...prep, testedUnits: [...prep.testedUnits, step.unitId] };
    if (step.kind === 'comeback') prep = startComeback(prep, step.topicIds);
    if (step.kind === 'mock') prep = { ...prep, mockDone: true };
  }
  assert.ok(steps < 15);
  assert.equal(prepProgress(prep, items).weak, 3);
});

test('a topic taken out of the syllabus leaves the prep, and passed topics can be skipped', () => {
  const prep = createPrep([{ ...items[1], completed: true }, { ...items[2], completed: true }, items[0]], units);
  assert.deepEqual(nextPrepStep(prep, items), { kind: 'topic', topicId: 'c' });
  assert.deepEqual(nextPrepStep(prep, items.filter((i) => i.id !== 'c')), { kind: 'mock' });
});

test('the mock gives every chapter a place', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, unitId: `u${i % 5}` }));
  const picked = pickMockTopics(many, { weak: ['t7'] });
  assert.equal(picked.length, 12);
  assert.equal(new Set(picked.map((p) => p.unitId)).size, 5);
  assert.ok(picked.some((p) => p.id === 't7'));
});

const DRIFTED =
  'Cultural Anthropology is simply the study of how different groups of people live. Imagine you are a detective in your school canteen, watching who shares samosas. It looks at how societies group people by class, race and ethnicity.';

test('an answer about the chapter does not pass for an answer about caste', () => {
  const ask = resolveFocus({ lastAsk: 'explain caste based societies', topicTitle: 'Cultural Anthropology' });
  assert.equal(ask.kind, 'ask');
  assert.equal(coversFocus(DRIFTED, ask), false);
  assert.equal(coversFocus('A caste society fixes your group at birth.', ask), true);
  assert.equal(notesCover([DRIFTED], ask), false);
  const bite = resolveFocus({ bite: { title: 'Caste-based societies', body: 'Your caste is fixed at birth. Caste decides who you marry.' }, topicTitle: 'Cultural Anthropology' });
  assert.equal(coversFocus(DRIFTED, bite), false);
});

test('"explain again" means the last real question', () => {
  for (const vague of ["i don't get it", 'explain again pls', 'give me an example']) assert.equal(isVagueAsk(vague), true, vague);
  for (const real of ['what is GDP', 'explain caste', 'NPV vs IRR']) assert.equal(isVagueAsk(real), false, real);
  assert.deepEqual(focusTerms('what is GDP'), ['gdp']);
});

test('a typed answer is an answer and a typed question is a question', () => {
  assert.equal(looksLikeWrittenAnswer('Caste is a closed system fixed at birth'), true);
  assert.equal(looksLikeWrittenAnswer('what does closed system mean in this question'), false);
  assert.equal(looksLikeWrittenAnswer("I don't understand what this is asking"), false);
});

test('marks are clamped to half marks and invented quotes are dropped', () => {
  const m = readMarking(
    { marks: 9.3, verdict: 'ok', gotRight: ['x'], fixes: [{ said: 'caste can change', problem: 'p', better: 'b' }, { said: 'never written', problem: 'p2', better: 'b2' }], idealAnswer: 'Full answer.' },
    { outOf: 5, answer: 'I think caste can change easily' },
  );
  assert.equal(m.marks, 5);
  assert.equal(m.fixes[0].said, 'caste can change');
  assert.equal(m.fixes[1].said, '');
  assert.equal(readMarking({ marks: 3.3, idealAnswer: 'a' }, { outOf: 5, answer: '' }).marks, 3.5);
  assert.equal(readMarking({ marks: null, idealAnswer: 'a' }, { outOf: 5, answer: '' }), null);
  assert.equal(readMarking({ marks: 3 }, { outOf: 5, answer: '' }), null);
  assert.equal(maxMarksFor({}), 5);
  assert.equal(maxMarksFor({ markingRubric: { maxMarks: 10 } }), 10);
});

test('without AI the marks are an honest estimate with the points of a full answer', () => {
  const q = { workedSolution: ['Step 1: Caste is fixed at birth.', 'Marriage stays inside the caste group.'], explanation: 'e' };
  const good = estimateMarking(q, 'Caste is fixed at birth and nobody can move out of it, and marriage happens only inside the same caste group, so it is a closed system for everyone');
  assert.equal(good.estimated, true);
  assert.ok(good.marks >= 4);
  const blank = estimateMarking(q, 'idk bro');
  assert.equal(blank.marks, 0);
  assert.equal(blank.fullMarksPoints.length, 2);
  assert.equal(isNonAnswer('No idea'), true);
  assert.equal(isNonAnswer('No idea is original in marketing'), false);
});

test('half-right answers earn half in the topic score', () => {
  const [row] = scoreByTopic([{ topicId: 't', title: 'T', correct: false, points: 0.5 }, { topicId: 't', title: 'T', correct: true }]);
  assert.equal(row.scorePct, 75);
});

test('the browser never receives the question being rewritten', () => {
  const s = publicSession({ state: { lastWritten: { question: { explanation: 'secret' } }, lastAsk: 'x' } });
  assert.equal('lastWritten' in s.state, false);
});
