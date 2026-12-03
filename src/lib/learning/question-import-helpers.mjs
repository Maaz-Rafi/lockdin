import { inflateRawSync } from 'node:zlib';

const MAX_XML_BYTES = 20 * 1024 * 1024;
const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;

function decodeXmlEntities(value) {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function findEocdOffset(buf) {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) return i;
  }
  return -1;
}

/**
 * Extract plain text from a .docx buffer using Node's built-in zlib (no external deps).
 */
export function extractDocxText(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.length < 22 || buf.readUInt32LE(0) !== LOCAL_FILE_HEADER_SIG) {
    throw new Error('The uploaded file is not a valid Word (.docx) archive.');
  }

  const eocdOffset = findEocdOffset(buf);
  if (eocdOffset < 0) {
    throw new Error('The uploaded Word (.docx) archive is incomplete.');
  }

  const centralDirSize = buf.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);
  const end = Math.min(buf.length, centralDirOffset + centralDirSize);

  let cursor = centralDirOffset;
  let documentXml = null;

  while (cursor + 46 <= end && buf.readUInt32LE(cursor) === CENTRAL_DIR_SIG) {
    const compression = buf.readUInt16LE(cursor + 10);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);
    const fileName = buf.toString('utf8', cursor + 46, cursor + 46 + nameLen);

    cursor += 46 + nameLen + extraLen + commentLen;

    if (fileName !== 'word/document.xml') continue;
    if (uncompressedSize > MAX_XML_BYTES) {
      throw new Error('The Word document is too large to process.');
    }
    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_HEADER_SIG) {
      throw new Error('The Word document header is damaged.');
    }

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = buf.subarray(dataStart, dataStart + compressedSize);

    if (compression === 0) {
      documentXml = slice.toString('utf8');
    } else if (compression === 8) {
      const inflated = inflateRawSync(slice, { maxOutputLength: MAX_XML_BYTES });
      documentXml = inflated.toString('utf8');
    } else {
      throw new Error('Unsupported compression method inside .docx file.');
    }
    break;
  }

  if (!documentXml) {
    throw new Error('Could not find document content inside the uploaded .docx file.');
  }

  const textWithBreaks = documentXml
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<w:cr\b[^>]*\/>/g, '\n')
    .replace(/<w:tab\b[^>]*\/>/g, ' ')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:tc>/g, ' ')
    .replace(/<[^>]+>/g, '');

  return decodeXmlEntities(textWithBreaks)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function stemFingerprint(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function cleanOptionLabel(option) {
  return String(option || '')
    .trim()
    .replace(/^(?:\([A-Da-d]\)|[A-Da-d][).:\-])\s+/, '')
    .trim();
}

function parseCorrectIndex(rawCorrect, options) {
  if (typeof rawCorrect === 'number' && Number.isInteger(rawCorrect)) {
    if (rawCorrect >= 0 && rawCorrect <= 3) return rawCorrect;
    if (rawCorrect >= 1 && rawCorrect <= 4) return rawCorrect - 1;
  }
  if (typeof rawCorrect === 'string') {
    const trimmed = rawCorrect.trim();
    const letterMatch = trimmed.match(/^(?:option\s*)?\(?([A-Da-d])\)?[).:\-]?$/i);
    if (letterMatch) {
      return letterMatch[1].toUpperCase().charCodeAt(0) - 65;
    }
    const digitMatch = trimmed.match(/^[1-4]$/);
    if (digitMatch) {
      return Number(trimmed) - 1;
    }
    const normalized = trimmed.toLowerCase();
    const byText = options.findIndex((opt) => opt.toLowerCase() === normalized);
    if (byText >= 0) return byText;
  }
  return -1;
}

/**
 * Validate and normalize extracted MCQ items against battle_bank constraints.
 */
export function normalizeImportedQuestions(items) {
  if (!Array.isArray(items)) {
    return { questions: [], skippedCount: 0, warnings: ['Parser did not return a question list.'] };
  }

  const questions = [];
  const seenStems = new Set();
  const warnings = [];
  let skippedCount = 0;

  for (let i = 0; i < items.length; i += 1) {
    const raw = items[i];
    if (!raw || typeof raw !== 'object') {
      skippedCount += 1;
      continue;
    }

    const questionText = String(raw.question ?? raw.question_text ?? '').trim();
    const rawOptions = Array.isArray(raw.options) ? raw.options : [];
    const options = rawOptions.map(cleanOptionLabel).filter(Boolean);
    const correct = parseCorrectIndex(raw.correct ?? raw.correct_answer ?? raw.answer, options);
    let explanation = String(raw.explanation ?? raw.reasoning ?? raw.rationale ?? '').trim();

    if (!questionText || questionText.length > 650) {
      skippedCount += 1;
      warnings.push(`Skipped item ${i + 1}: question text is empty or exceeds 650 characters.`);
      continue;
    }
    if (options.length !== 4 || new Set(options.map((o) => o.toLowerCase())).size !== 4) {
      skippedCount += 1;
      warnings.push(`Skipped "${questionText.slice(0, 48)}…": must have exactly 4 distinct options.`);
      continue;
    }
    if (correct < 0 || correct > 3) {
      skippedCount += 1;
      warnings.push(`Skipped "${questionText.slice(0, 48)}…": could not determine correct option (A–D).`);
      continue;
    }

    if (!explanation) {
      explanation = 'Answer verified from the uploaded chapter question bank.';
    } else if (explanation.length > 1200) {
      explanation = `${explanation.slice(0, 1197)}...`;
    }

    const fp = stemFingerprint(questionText);
    if (!fp || seenStems.has(fp)) {
      skippedCount += 1;
      continue;
    }
    seenStems.add(fp);

    questions.push({
      question: questionText,
      options,
      correct,
      explanation,
    });
  }

  return { questions, skippedCount, warnings };
}
