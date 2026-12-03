import 'server-only';

import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';
import { LearningError } from './server';
import { extractDocxText, normalizeImportedQuestions } from './question-import-helpers.mjs';

export type ImportedQuestion = {
  question: string;
  options: [string, string, string, string];
  correct: number;
  explanation: string;
};

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const PDF_MIME = 'application/pdf';

const EXTRACT_SCHEMA = {
  type: SchemaType.OBJECT,
  properties: {
    questions: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          question: { type: SchemaType.STRING },
          options: {
            type: SchemaType.ARRAY,
            items: { type: SchemaType.STRING },
          },
          correct: { type: SchemaType.INTEGER },
          explanation: { type: SchemaType.STRING },
        },
        required: ['question', 'options', 'correct', 'explanation'],
      },
    },
  },
  required: ['questions'],
};

function detectKind(file: File, bytes: Buffer): 'docx' | 'pdf' {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.docx') || file.type === DOCX_MIME) {
    if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50) {
      throw new LearningError(400, 'The uploaded .docx file appears invalid or corrupted.');
    }
    return 'docx';
  }
  if (lower.endsWith('.pdf') || file.type === PDF_MIME) {
    if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new LearningError(400, 'The uploaded .pdf file appears invalid or corrupted.');
    }
    return 'pdf';
  }
  throw new LearningError(400, 'Upload a Word (.docx) or PDF (.pdf) file.');
}

export async function parseUploadedQuestionFile(
  file: File,
  meta: { subjectName: string; chapterName: string; difficulty: 'easy' | 'medium' | 'hard' },
  signal: AbortSignal,
): Promise<{
  questions: ImportedQuestion[];
  skippedCount: number;
  warnings: string[];
}> {
  if (!file || file.size < 1 || file.size > MAX_UPLOAD_BYTES) {
    throw new LearningError(400, 'Upload a .docx or .pdf file up to 4 MB.');
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new LearningError(503, 'GEMINI_API_KEY is required to extract questions from uploaded files.');
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const kind = detectKind(file, bytes);

  const instruction = `You are a strict document parser for academic MCQ question banks.
Subject: ${meta.subjectName}
Chapter: ${meta.chapterName}
Difficulty: ${meta.difficulty}

TASK:
Extract EVERY multiple-choice question present in the uploaded document verbatim/faithfully.
DO NOT invent, rewrite, or add new questions that are not in the document.
For each question:
1. "question": the question text (max 650 chars).
2. "options": array of EXACTLY 4 option strings in order (strip leading A./B./C./D. labels if present).
3. "correct": 0-based integer index (0, 1, 2, or 3) matching the answer key given in the document.
4. "explanation": the reasoning/explanation from the document (max 1200 chars). If the document gives only an answer key without a written explanation, briefly state why that option is correct based on the question.

Return valid JSON matching the schema.`;

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: 'gemini-2.5-flash',
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: EXTRACT_SCHEMA as never,
      temperature: 0.1,
      maxOutputTokens: 16384,
    },
  });

  let parts: Array<string | { inlineData: { mimeType: string; data: string } }>;
  if (kind === 'docx') {
    let text = '';
    try {
      text = extractDocxText(bytes);
    } catch (error) {
      throw new LearningError(400, error instanceof Error ? error.message : 'Could not read .docx file.');
    }
    if (text.length < 30) {
      throw new LearningError(400, 'The uploaded Word document contains too little readable text.');
    }
    parts = [`${instruction}\n\nDOCUMENT TEXT:\n"""\n${text.slice(0, 120_000)}\n"""`];
  } else {
    parts = [
      {
        inlineData: {
          mimeType: PDF_MIME,
          data: bytes.toString('base64'),
        },
      },
      instruction,
    ];
  }

  const result = await model.generateContent(parts, { signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]) });
  const rawText = result.response.text();
  let parsed: { questions?: unknown[] } | unknown[];
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new LearningError(502, 'Could not parse extracted questions from the uploaded file. Try a cleaner format.');
  }

  const items = Array.isArray(parsed) ? parsed : parsed?.questions ?? [];
  const normalized = normalizeImportedQuestions(items);
  if (!normalized.questions.length) {
    throw new LearningError(
      422,
      'No valid 4-option MCQs with answers could be extracted from this file. Check that each question has 4 options and an answer key.',
    );
  }

  return normalized as {
    questions: ImportedQuestion[];
    skippedCount: number;
    warnings: string[];
  };
}
