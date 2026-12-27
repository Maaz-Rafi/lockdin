import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanBeats, cleanLesson, cleanShow, cleanSources, doubtKey, doubtOverlap, FIXED_LINES, freshQuestion, lessonLines, lineText, looksPersonal, mapShows, questionAt, speakable,
} from '../../src/lib/tutor/lesson.mjs';
import { SKETCH_NAMES } from '../../src/lib/tutor/icons.mjs';
import {
  addQuestions, applyFixes, applyPunch, explanationPages, insertBeats, isMaths, lessonLength, MAX_TOPICS, mergePoints, notesForTopic, parsePoints, parseTopics, sliceNotes, slideFacts, tagSources, topicTarget, unusedPages, webNeed,
} from '../../src/lib/tutor/generate-helpers.mjs';
import { BOARD_NOTES, lessonNotes, pickTopics, showText } from '../../src/lib/tutor/as-notes.mjs';
import { bitesFromNotes } from '../../src/lib/guide/lesson-bites.mjs';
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
const slides = (count, text = (i) => `Slide about idea number ${i} `.repeat(30)) => Array.from({ length: count }, (_, i) => ({ page: i + 1, text: text(i + 1) }));

test('every word of every file is read, also when there are two files of a kind', () => {
  const long = 'x'.repeat(30000) + ' THE LAST WORD';
  const sources = tagSources([source('S', [{ page: 1, text: 'short but gold' }]), source('P', slides(60)), source('P', [{ page: 3, text: long }]), source('L', slides(5))]);
  assert.deepEqual(sources.map((item) => item.tag), ['P', 'Pb', 'L', 'S']);
  const slices = sliceNotes(sources);
  const all = slices.join('\n');
  for (const piece of ['[P60]', '[Pb3]', '[L5]', '[S1] short but gold', 'THE LAST WORD']) assert.ok(all.includes(piece), piece);
  assert.ok(slices.every((slice) => slice.length <= 14000));
});

test('only professor slides that are mostly pictures may be shown on the board', () => {
  const facts = slideFacts(tagSources([source('L', slides(4, () => 'tiny')), source('P', slides(4, (i) => (i > 2 ? 'tiny' : 'long '.repeat(80))))]));
  assert.deepEqual(facts, { visualPages: [4], professorVersion: 'v-P' });
  assert.equal(slideFacts([]).professorVersion, null);
});

test('Explain the PPT becomes pages that remember their slide', () => {
  const pages = explanationPages('Big picture.', {
    walkthrough: [{ pageNumber: 4, title: 'Descent', summary: 'Who counts as family.' }], keyTerms: [{ term: 'Kin', definition: 'Family', pageNumber: 4 }], examFocus: ['Learn the types.'], junk: 1,
  }, 'P');
  assert.equal(pages.length, 2);
  assert.equal(pages[1].about, 'P4');
  assert.match(pages[1].text, /Descent[\s\S]*Kin means Family/);
  assert.match(pages[0].text, /Big picture[\s\S]*Learn the types/);
  assert.deepEqual(explanationPages('', null, 'P'), []);
});

test('pages nobody took a point from are read a second time', () => {
  const sources = tagSources([source('P', slides(3)), source('E', [{ page: 1, about: 'P1', text: 'Explains slide one in many more words than eighty letters, so it is long enough to count here.' }])]);
  assert.deepEqual(unusedPages(sources, [{ text: 'a', from: ['p1'] }]).flatMap((item) => item.pages.map((page) => `${item.tag}${page.page}`)), ['P2', 'P3']);
});

test('no point is ever lost between reading and topics', () => {
  const points = mergePoints([
    parsePoints({ points: Array.from({ length: 40 }, (_, i) => ({ text: `Idea ${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${i} matters`, from: [`P${i + 1}`, 'junk!'] })) }),
    [{ text: 'Only the syllabus names this', from: [], syllabus: true }, { text: 'idea a0 matters', from: ['L1'] }],
  ]);
  assert.equal(points.length, 41, 'the same words count once');
  assert.deepEqual(points[0].from, ['P1', 'L1']);
  const topics = parseTopics({
    // 30 to 41 are forgotten, 21 and 22 are taught together, and 20 is listed twice.
    topics: [
      { title: 'First', ideas: Array.from({ length: 20 }, (_, i) => ({ text: `idea ${i}`, points: [i + 1] })) },
      { title: 'Second', ideas: [{ text: 'Both of them', points: [21, 22] }, { text: 'Rest', points: [20, 23, 24, 25, 26, 27, 28, 29, 999] }] },
    ],
  }, points);
  const parts = topics.flatMap((topic) => topic.points.flatMap((point) => point.parts ?? [point.text]));
  assert.equal(parts.length, points.length);
  assert.equal(new Set(parts).size, points.length);
  assert.ok(parts.includes('Only the syllabus names this'));
  const both = topics[1].points[0];
  assert.equal(both.text, 'Both of them');
  assert.ok(both.from.includes('P21') && both.from.includes('P22'), 'joined points keep all their pages');
  assert.ok(webNeed(topics[1].points, 'x'.repeat(50000)) > 1, 'a joined point that no page explains still asks for the web');
  assert.ok(topics[1].points[1].syllabus, 'a forgotten syllabus point still counts as syllabus');
  assert.equal(parseTopics({ topics: [{ title: 'A', points: [1] }, { title: 'B', points: [2] }] }, points), null, 'a plan that forgot most points is refused');
  assert.equal(parseTopics({ topics: [{ title: 'Only one', points: points.map((_, i) => i + 1) }] }, points), null);
});

test('a chapter never gets more than 7 topics, whatever the planner sends, and nothing is dropped', () => {
  const points = Array.from({ length: 290 }, (_, i) => ({ text: `p${i}`, from: [] }));
  const topics = parseTopics({ topics: Array.from({ length: 58 }, (_, i) => ({ title: `A rather long topic title ${i}`, points: [1, 2, 3, 4, 5].map((n) => i * 5 + n) })) }, points);
  assert.equal(topics.length, MAX_TOPICS);
  assert.equal(MAX_TOPICS, 7);
  assert.equal(topics.flatMap((topic) => topic.points).length, 290);
  assert.ok(topics.every((topic) => topic.title.length <= 120 && !/and more and/.test(topic.title)));
  assert.ok(topicTarget(5) === 2 && topicTarget(60) === 7 && topicTarget(1000) === 7);
  for (let ideas = 1; ideas < 40; ideas++) assert.ok(lessonLength(ideas).most <= 22 && lessonLength(ideas).least >= 10);
});

test('a topic gets every page its points came from', () => {
  const sources = tagSources([source('P', [{ page: 1, text: 'Welcome everyone' }, { page: 2, text: 'Matrilocal residence among the Khasi' }]), source('E', [{ page: 1, about: 'P2', text: 'The husband moves in.' }])]);
  const text = notesForTopic(sources, { title: 'Matrilocal residence', points: [{ text: 'Khasi', from: ['P2'] }] });
  assert.ok(text.includes('[P2]') && text.includes('The husband moves in') && !text.includes('Welcome'));
  assert.ok(notesForTopic(tagSources([source('P', slides(60, () => 'word '.repeat(300)))]), { title: 'All', points: [{ text: 'x', from: Array.from({ length: 60 }, (_, i) => `P${i + 1}`) }] }).includes('[P60]'));
});

test('the web is asked only where the notes say too little', () => {
  assert.equal(webNeed([{ text: 'a', from: ['P1'] }], 'x'.repeat(5000)), 0);
  assert.ok(webNeed([{ text: 'a', from: [] }], 'x'.repeat(5000)) > webNeed([{ text: 'a', from: ['P1'] }], 'x'.repeat(100)));
});

test('new questions always have exactly 4 options and the right one stays right', () => {
  const raw = { q: 'Which?', options: ['Right', 'b', 'c', 'd'], answer: 0, right: 'Yes.', wrong: { say: 'No.' } };
  const places = new Set();
  for (let i = 0; i < 60; i++) {
    const item = freshQuestion(raw);
    assert.equal(item.options.length, 4);
    assert.equal(item.options[item.answer], 'Right');
    places.add(item.answer);
  }
  assert.ok(places.size > 1, 'the right answer moves around');
  for (const options of [['a', 'b', 'c'], ['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'All of the above'], ['a', 'b', 'c', 'Both A and B']]) assert.equal(freshQuestion({ ...raw, options }), null, options.join());
});

const deep = () => {
  const base = cleanLesson({ beats: Array.from({ length: 16 }, (_, i) => beat(`Line ${i} is said here.`, i % 2 ? null : { t: 'note', text: `note ${i}` })), quiz });
  base.beats[15].point = { beat: 2, style: 'circle' };
  const item = (q) => ({ q, options: ['Right', 'b', 'c', 'd'], answer: 0, right: 'Yes.', wrong: { say: `${q} because.`, show: { t: 'picture', prompt: 'secret prompt', caption: 'c', icon: 'house' } } });
  return cleanLesson(addQuestions(base, {
    warm: [item('w one'), item('w two'), item('w three')], checks: [{ ...item('c one'), after: 1 }, { ...item('c two'), after: 4 }, { ...item('c three'), after: 99 }],
    quiz: [item('q one'), item('q two'), item('q three')], write: [{ q: 'Explain it.', marks: 5, points: ['first', 'second'], model: 'A full answer.' }],
  }));
};

test('guesses, checks, quiz and the written question land where they belong', () => {
  const made = deep();
  assert.equal(made.warm.length, 2);
  assert.deepEqual(made.beats.flatMap((item, i) => (item.check ? [i] : [])), [3, 6, 13]);
  assert.equal(made.write.length, 1);
  assert.equal(addQuestions(made, { quiz: [] }), null);
  assert.equal(addQuestions(made, { quiz: made.quiz, write: made.write }, { written: false }).write.length, 1, 'keeps what was there');
  assert.ok(isMaths('Business Statistics') && isMaths('Quantitative Techniques') && !isMaths('Sociology') && !isMaths('Aftermath of War'));
  assert.equal(questionAt(made, 'c3').q, 'c one');
  assert.equal(questionAt(made, 'b3'), null);
  assert.equal(lineText(made, 'w0'), 'w one');
  assert.equal(lineText(made, 'c3w'), 'c one because.');
  assert.equal(lineText(made, 's0'), 'Explain it.');
  const lines = lessonLines(made);
  for (const words of ['w one', 'c two', 'q three', 'Explain it.']) assert.ok(lines.includes(words), `${words} is recorded`);
  const hidden = JSON.stringify(mapShows(made, (show) => (show.t === 'picture' ? { ...show, prompt: '' } : show)));
  assert.ok(!hidden.includes('secret prompt'));
});

test('lines added for a missing point keep circles and checks in place', () => {
  const { lesson: next, taught } = insertBeats(deep(), [{ point: 2, after: 1, beats: [beat('Extra one.', { t: 'note', text: 'x' }), beat('Extra two.')] }, { point: 5, after: 99, beats: [beat('Late one.')] }, { point: 6, beats: [] }]);
  assert.deepEqual(taught, [2, 5]);
  assert.equal(next.beats.length, 19);
  assert.equal(next.beats[2].say, 'Extra one.');
  assert.equal(next.beats[next.beats.at(-1).point.beat].say, 'Line 2 is said here.');
  assert.equal(next.beats[5].check.q, 'c one');
  assert.equal(next.beats.at(-1).say, 'Line 15 is said here.');
});

test('memory tricks and trees are kept, broken ones are dropped', () => {
  assert.equal(cleanShow({ t: 'trick', text: 'P-M-N', items: ['P = Patri'], meaning: 'three homes' }).items.length, 1);
  assert.equal(cleanShow({ t: 'trick', text: '' }), null);
  assert.equal(cleanShow({ t: 'tree', root: 'Residence', branches: [{ label: 'Patrilocal', items: ['his home'] }, { label: 'Matrilocal' }] }).branches.length, 2);
  assert.equal(cleanShow({ t: 'tree', root: 'Residence', branches: [] }), null);
});

test('web pages are plain https links without tracking', () => {
  assert.deepEqual(cleanSources([{ url: 'https://a.org/x?utm_source=openai&id=2', title: 'A' }, { url: 'https://a.org/x?id=2' }, { url: 'javascript:alert(1)' }, { url: 'http://b.org' }]), [{ title: 'A', url: 'https://a.org/x?id=2' }]);
});

test('every drawing the writer may name exists in the browser', () => {
  const drawn = readFileSync(new URL('../../src/components/tutor/sketches.ts', import.meta.url), 'utf8');
  for (const name of SKETCH_NAMES) assert.match(drawn, new RegExp(`\\b${name}: [A-Z]`), name);
});

test('a friend chat and a myth are kept, broken ones are dropped', () => {
  assert.equal(cleanShow({ t: 'chat', lines: [{ who: 'Riya', text: 'Rent is a cost?' }, { who: 'Kabir', text: 'Yes' }] }).lines.length, 2);
  assert.equal(cleanShow({ t: 'chat', lines: [{ who: 'Riya', text: 'Alone' }] }), null);
  assert.equal(cleanShow({ t: 'myth', myth: 'Only cash is an asset' }), null);
  assert.ok(cleanShow({ t: 'myth', myth: 'Only cash is an asset', fact: 'Machines count too' }));
});

test('Lockie reuses a lesson as notes, without its questions or marking points', () => {
  const full = {
    warm: [{ q: 'SECRET warm', options: ['a', 'b'], answer: 0, right: 'r', wrong: { say: 'w' } }],
    beats: [
      { say: 'Hook about hostels.', show: { t: 'title', text: 'Determinants' } },
      { say: 'A determinant is one number made from a square matrix.', show: { t: 'define', term: 'Determinant', meaning: 'a **single number**' }, check: { q: 'SECRET check', options: ['a', 'b'], answer: 0, right: 'r', wrong: { say: 'w' } } },
      { say: 'Cross multiply and subtract.', show: { t: 'trick', text: 'Down minus up', items: [], meaning: '' } },
    ],
    quiz: [{ q: 'SECRET quiz', options: ['a', 'b'], answer: 0, right: 'r', wrong: { say: 'w' } }],
    write: [{ q: 'Define it', marks: 2, points: ['SECRET point'], model: 'SECRET model' }],
  };
  const text = lessonNotes('Determinants', full, 'what is a determinant', 3000);
  assert.ok(text.startsWith(`[${BOARD_NOTES}: Determinants]`) && text.includes('single number') && text.includes('Down minus up'));
  assert.ok(!text.includes('SECRET') && !text.includes('**'));
  const short = lessonNotes('Determinants', full, 'what is a determinant', 170);
  assert.ok(short.length <= 170 && short.includes('one number made'), 'the line that answers it stays when room is short');
  assert.ok(!bitesFromNotes({ topicTitle: 'Determinants', passages: [text] }).some((bite) => bite.body.includes('[Lockie')));
});

test('only lessons about the question are used, a single chapter may be used as a whole', () => {
  const topics = [{ title: 'Types of matrices', brief: { points: [{ text: 'Row and column', parts: ['diagonal matrix'] }] } }, { title: 'Inverse of a matrix', brief: null }];
  assert.deepEqual(pickTopics(topics, 'diagonal', false).map((topic) => topic.title), ['Types of matrices']);
  assert.equal(pickTopics(topics, 'photosynthesis', false).length, 0);
  assert.equal(pickTopics(topics, 'photosynthesis', true).length, 2);
});

test('every board form the writer may use can be read as notes', () => {
  const src = readFileSync(new URL('../../src/lib/tutor/lesson.mjs', import.meta.url), 'utf8');
  const forms = [...src.slice(src.indexOf('function cleanShow'), src.indexOf('function cleanBeat')).matchAll(/case '(\w+)'/g)].map((match) => match[1]);
  const all = { text: 'x', term: 't', meaning: 'm', title: 'h', items: ['i', { label: 'l' }], head: ['a', 'b'], rows: [['1', '2']], root: 'r', branches: [{ label: 'b', items: [] }], lines: [{ who: 'A', text: 'x' }], myth: 'x', fact: 'y' };
  for (const t of forms) if (!['title', 'picture', 'slide'].includes(t)) assert.ok(showText({ ...all, t }), t);
});
