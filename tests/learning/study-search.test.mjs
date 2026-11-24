import assert from 'node:assert/strict';
import test from 'node:test';
import { noteSearchPassages, readStudySearchInput, studyGenerationMessage, studySearchStatus, validStudySearchResults } from '../../src/lib/learning/study-search.mjs';

test('source selection is deduplicated, bounded, and empty selections remain explicit', () => {
  assert.deepEqual(readStudySearchInput({ query: '  ledger  ', selectedResourceIds: ['resource-1', 'resource-1'] }), {
    ok: true, query: 'ledger', ids: ['resource-1'],
  });
  assert.deepEqual(readStudySearchInput({ query: '', selectedResourceIds: [] }), { ok: true, query: '', ids: [] });
  assert.equal(readStudySearchInput({ query: 'test', selectedResourceIds: ['bad id'] }).code, 'STUDY_SEARCH_SOURCES_INVALID');
  assert.equal(readStudySearchInput({ query: 'x'.repeat(301), selectedResourceIds: [] }).code, 'STUDY_SEARCH_QUERY_INVALID');
  assert.equal(readStudySearchInput({ query: 'x', selectedResourceIds: Array(13).fill('resource') }).ok, false);
});

test('search results include only selected-source excerpts with real matching page or paragraph citations', () => {
  const sources = [
    { id: 'resource-a', title: 'Ledger basics', version: 'version-a' },
    { id: 'note-a', title: 'My notes', version: null },
  ];
  const results = validStudySearchResults(sources, [
    { resource_id: 'resource-a', version_id: 'version-a', page_number: 3, content: 'Debits and credits balance.', score: 0.9 },
    { resource_id: 'resource-a', version_id: 'wrong-version', page_number: 3, content: 'Unverified version.', score: 1 },
    { resource_id: 'resource-a', version_id: 'version-a', page_number: null, content: 'No page reference.', score: 1 },
    { resource_id: 'other-resource', version_id: 'version-x', page_number: 1, content: 'Unselected source.', score: 1 },
    { resource_id: 'resource-a', version_id: 'version-a', page_number: 4, content: 'Unranked passage.', score: 0 },
    { resource_id: 'note-a', version_id: null, page_number: null, paragraph: 2, content: 'Personal note excerpt.', score: 0.4 },
  ]);
  assert.equal(results.length, 2);
  assert.deepEqual(results.map(item => [item.citation.resourceId, item.citation.pageNumber, item.citation.paragraph]), [
    ['resource-a', 3, undefined], ['note-a', null, 2],
  ]);
  assert.equal(results[0].citation.versionId, 'version-a');
  assert.match(results[0].excerpt, /Debits and credits/);
});

test('personal note search returns exact paragraph references without generating answers', () => {
  const passages = noteSearchPassages([{ id: 'note-1', content: 'Capital is a source.\n\nWorking capital funds operations.' }], 'working capital');
  const match = passages.find(passage => passage.paragraph === 2);
  assert.ok(match);
  assert.equal(match.content, 'Working capital funds operations.');
  assert.deepEqual(noteSearchPassages([{ id: 'note-1', content: 'No relevant text.' }], 'ledger'), []);
});

test('source statuses distinguish processing, a missing index, and indexed no-match results', () => {
  const source = { id: 'resource-a', version: 'version-a' };
  assert.equal(studySearchStatus(source, { processing: 'processing' }), 'processing');
  assert.equal(studySearchStatus(source), 'ready · no readable index');
  assert.equal(studySearchStatus(source, { indexed: true }), 'indexed · no matching passage');
  assert.equal(studySearchStatus(source, { indexed: true, matched: true }), 'indexed · matches found');
});

test('generation gate errors explain the blocked state and preserve access to saved study work', () => {
  assert.match(studyGenerationMessage('AI_DISABLED'), /not approved/);
  assert.match(studyGenerationMessage('AI_ADULT_VERIFICATION_REQUIRED'), /Adult eligibility/);
  assert.match(studyGenerationMessage('AI_ADULT_ELIGIBILITY_UNAVAILABLE'), /could not be verified/);
  assert.match(studyGenerationMessage('AI_NOT_CONFIGURED'), /provider is configured/);
  assert.match(studyGenerationMessage('AI_NO_INDEX'), /no readable index/);
  assert.match(studyGenerationMessage('AI_SOURCE_CHANGED'), /inaccessible or changed/);
  assert.match(studyGenerationMessage('AI_QUOTA_EXCEEDED'), /usage limit/);
  assert.match(studyGenerationMessage('AI_TIMEOUT'), /timed out/);
});
