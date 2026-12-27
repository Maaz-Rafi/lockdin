import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileNames, fileType, folderRows, highlight, lastStop, matchesAll, pageWord, rankSlides, searchWords, shelfOf, snippet } from '../../src/lib/learning/vault.mjs';

const file = (id, category, unit_id, extra = {}) => ({ id, category, unit_id, subject_id: 's1', title: id, file_kind: 'pdf', accessible: true, ...extra });

test('every file lands in one of the three columns, old categories included', () => {
  assert.deepEqual(['professor', 'teacher', 'premium_lockdin', 'premium', 'short_written', 'student'].map(shelfOf), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual(['ppt', 'pptx', 'pdf', 'docx', 'link', 'odd'].map(fileType), ['PPT', 'PPT', 'PDF', 'DOC', 'LINK', 'FILE']);
  assert.equal(pageWord('pptx'), 'slide');
  assert.equal(pageWord('pdf'), 'page');
});

test('a folder shows chapters that have files, and never loses a file without a chapter', () => {
  const chapters = [
    { id: 'c1', subject_id: 's1', unit_number: 1, name: 'Culture' },
    { id: 'c2', subject_id: 's1', unit_number: 2, name: 'Empty one' },
    { id: 'c3', subject_id: 's1', unit_number: 6, display_label: '6 & 7', name: 'Power' },
    { id: 'c9', subject_id: 's2', unit_number: 1, name: 'Other subject' },
  ];
  const files = [file('a', 'professor', 'c1'), file('b', 'premium_lockdin', 'c1'), file('c', 'short_written', 'c3'),
    file('d', 'professor', null), file('e', 'professor', 'gone'), file('x', 'professor', 'c9', { subject_id: 's2' })];
  const rows = folderRows('s1', chapters, files);
  assert.deepEqual(rows.map((row) => [row.number, row.name, row.cells.map((cell) => cell.map((f) => f.id).join())]), [
    ['1', 'Culture', ['a', 'b', '']], ['6 & 7', 'Power', ['', '', 'c']], ['', 'Whole subject', ['d,e', '', '']],
  ]);
  assert.equal(rows.flatMap((row) => row.cells.flat()).length, 5);
});

test('one file is named by its type, several by what makes them different', () => {
  assert.deepEqual(fileNames([file('Culture', 'professor', 'c1', { file_kind: 'pptx' })], 'Culture'), ['PPT']);
  const many = ['Culture: Class 1', 'Culture - Class 2', 'Culture'].map((title) => file('f', 'professor', 'c1', { title }));
  assert.deepEqual(fileNames(many, 'Culture'), ['Class 1', 'Class 2', 'PDF 3']);
  const same = ['Notes', 'Notes'].map((title) => file('f', 'professor', 'c1', { title }));
  assert.deepEqual(fileNames(same, 'Culture'), ['PDF 1', 'PDF 2']);
});

test('search finds word families, marks them, and cannot be broken by symbols', () => {
  assert.deepEqual(searchWords('  Culture, culture & (power)* '), ['culture', 'power']);
  assert.ok(matchesAll(['cultures'], 'Cultural Anthropology'));
  assert.ok(!matchesAll([], 'anything'));
  assert.deepEqual(highlight('Many cultures agree', ['culture']).filter((part) => part.hit).map((part) => part.text), ['cultures']);
  assert.equal(highlight('a (b) c', searchWords('(((')).map((part) => part.text).join(''), 'a (b) c');
  assert.deepEqual(highlight('subculture', ['culture']), [{ text: 'subculture', hit: false }]);
  for (const text of ['Culture is learned', 'x'.repeat(300) + ' culture', 'word '.repeat(80) + 'culture ' + 'tail '.repeat(80)]) {
    const piece = snippet(text, ['culture']);
    assert.match(piece, /culture/i);
    assert.ok(piece.length <= 140, String(piece.length));
  }
  assert.equal(snippet('nothing here', ['culture']), null);
});

test('slide results: best first, one per slide, at most three per file', () => {
  const chunk = (resource_id, page_number, content) => ({ resource_id, page_number, content });
  const found = rankSlides([
    ...[1, 2, 3, 4, 5].map((page) => chunk('big', page, 'culture')),
    chunk('big', 1, 'culture again'), chunk('best', 7, 'power and culture'), chunk('no', 1, 'unrelated'),
  ], ['culture', 'power']);
  assert.deepEqual(found[0], { resourceId: 'best', page: 7, text: 'power and culture' });
  assert.equal(found.filter((slide) => slide.resourceId === 'big').length, 3);
  assert.equal(new Set(found.map((slide) => `${slide.resourceId}:${slide.page}`)).size, found.length);
  assert.ok(!found.some((slide) => slide.resourceId === 'no'));
});

test('Continue skips files that are locked, finished, only opened, or gone', () => {
  const files = [file('locked', 'professor', null, { accessible: false }), file('done', 'professor', null, { page_count: 9 }),
    file('new', 'professor', null, { page_count: 9 }), file('mid', 'professor', null, { page_count: 31 })];
  const read = [['gone', 4], ['locked', 4], ['done', 9], ['new', 1], ['mid', 14]].map(([resource_id, last_page]) => ({ resource_id, last_page }));
  assert.deepEqual(lastStop(read, files), { resourceId: 'mid', page: 14 });
  assert.equal(lastStop(read.slice(0, 4), files), null);
});

test('slide search only reads files this student can open, and is rate limited', () => {
  const route = readFileSync('src/app/api/student/vault-search/route.ts', 'utf8');
  assert.match(route, /file\.accessible/);
  assert.match(route, /\.in\('version_id', group\)/);
  assert.match(route, /rateLimit\(/);
  const vault = readFileSync('src/components/learning/Vault.tsx', 'utf8');
  assert.match(vault, /lockdin\.resource-bookmarks\.v1\./, 'bookmarks students already have must survive');
  assert.equal((vault.match(/<select\b/g) ?? []).length, 1, 'the semester is the only dropdown');
});

test('page counts are read from the file version, because resources has no such column', () => {
  for (const path of ['src/lib/learning/server.ts', 'src/app/api/student/resources/[id]/progress/route.ts'])
    assert.doesNotMatch(readFileSync(path, 'utf8'), /unit_id, page_count/);
});
