import test from 'node:test';
import assert from 'node:assert/strict';
import { documentLimits } from '../../src/lib/learning/limits.mjs';

test('processing limits support lower owner limits and reject unsafe configuration', () => {
  assert.deepEqual(documentLimits({}), { maxUploadMb: 50, maxUploadBytes: 52428800, maxPages: 300 });
  assert.deepEqual(documentLimits({ LEARNING_MAX_UPLOAD_MB: '10', LEARNING_MAX_PAGES: '40' }), { maxUploadMb: 10, maxUploadBytes: 10485760, maxPages: 40 });
  for (const value of ['0', '-1', '1.5', 'garbled', '999999']) {
    assert.equal(documentLimits({ LEARNING_MAX_UPLOAD_MB: value, LEARNING_MAX_PAGES: value }).maxUploadMb, 50);
    assert.equal(documentLimits({ LEARNING_MAX_PAGES: value }).maxPages, 300);
  }
});
