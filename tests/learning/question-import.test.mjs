import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import {
  extractDocxText,
  normalizeImportedQuestions,
} from '../../src/lib/learning/question-import-helpers.mjs';

function buildMinimalDocx(xmlContent) {
  const nameBuf = Buffer.from('word/document.xml', 'utf8');
  const uncompressed = Buffer.from(xmlContent, 'utf8');
  const compressed = deflateRawSync(uncompressed);

  const localHeader = Buffer.alloc(30 + nameBuf.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(8, 8);
  localHeader.writeUInt32LE(compressed.length, 18);
  localHeader.writeUInt32LE(uncompressed.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(localHeader, 30);

  const centralHeader = Buffer.alloc(46 + nameBuf.length);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(8, 10);
  centralHeader.writeUInt32LE(compressed.length, 20);
  centralHeader.writeUInt32LE(uncompressed.length, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt32LE(0, 42);
  nameBuf.copy(centralHeader, 46);

  const centralOffset = localHeader.length + compressed.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralHeader.length, 12);
  eocd.writeUInt32LE(centralOffset, 16);

  return Buffer.concat([localHeader, compressed, centralHeader, eocd]);
}

test('extractDocxText reads paragraphs and decodes XML entities from .docx', () => {
  const docx = buildMinimalDocx(
    '<w:document><w:body><w:p><w:r><w:t>1. What is GDP &amp; GNP?</w:t></w:r></w:p><w:p><w:r><w:t>A. Output</w:t></w:r></w:p></w:body></w:document>',
  );
  const text = extractDocxText(docx);
  assert.match(text, /1\. What is GDP & GNP\?/);
  assert.match(text, /A\. Output/);
});

test('normalizeImportedQuestions cleans option labels, supports letter answers, and deduplicates', () => {
  const result = normalizeImportedQuestions([
    {
      question: 'What is opportunity cost?',
      options: ['A. Next best alternative forgone', 'B. Sunk cost', 'C. Fixed cost', 'D. Total revenue'],
      correct: 'A',
      explanation: 'Opportunity cost measures the value of the next best alternative.',
    },
    {
      question: 'What is opportunity cost?',
      options: ['Next best alternative forgone', 'Sunk cost', 'Fixed cost', 'Total revenue'],
      correct: 0,
      explanation: 'Duplicate stem should be skipped.',
    },
    {
      question: 'Invalid item with 3 options',
      options: ['One', 'Two', 'Three'],
      correct: 0,
    },
  ]);

  assert.equal(result.questions.length, 1);
  assert.equal(result.questions[0].options[0], 'Next best alternative forgone');
  assert.equal(result.questions[0].correct, 0);
  assert.equal(result.skippedCount, 2);
});
