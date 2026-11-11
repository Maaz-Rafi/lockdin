import assert from 'node:assert/strict';
import test from 'node:test';
import { chapterTargets, markdownWords, outputBudget, revisionChapter, splitWordTarget, wantsAllFiles, wantsStudyPack, wordTarget } from '../../src/lib/learning/study-intent.mjs';

test('the original exam prompt routes to a pack before Gemini and respects per-chapter lengths', () => {
  for (const [value, words] of [['100', 100], ['500', 500], ['1,000', 1000]]) {
    const question = `I have an exam tomorrow. I have attached all the PDF sources. Go through all of them one by one, chapter-wise, starting from the first chapter, "What is Anthropology," to the last chapter. I want short notes around ${value} words for each chapter.`;
    assert.equal(wantsStudyPack(question), true);
    assert.equal(wantsAllFiles(question), true);
    assert.deepEqual(wordTarget(question), { words, total: false });
  }
  assert.equal(wantsStudyPack('Compare kinship and descent in a table.'), false);
  assert.equal(wantsStudyPack('Compare chapters 1 and 2 in a table using my notes.'), false);
  assert.deepEqual(wordTarget('Write 501 words total across all chapters.'), { words: 501, total: true });
  assert.deepEqual(chapterTargets(501, true, 3), [167, 167, 167]);
  assert.deepEqual(chapterTargets(500, true, 3), [167, 167, 166]);
  assert.deepEqual(splitWordTarget(2400), [800, 800, 800]);
  assert.ok(outputBudget(1000) > outputBudget(100));
  assert.equal(markdownWords('## Culture\nA shared practice. [S1]'), 4);
});

test('chapter revision identifies the existing pack chapter by its course number or title', () => {
  const chapter = { number: 2, title: 'What is Anthropology?' };
  assert.equal(revisionChapter('Make chapter two shorter', [chapter]), chapter);
  assert.equal(revisionChapter('Condense What is Anthropology?', [chapter]), chapter);
  assert.equal(revisionChapter('Explain chapter two', [chapter]), undefined);
});
