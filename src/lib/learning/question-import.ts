import 'server-only';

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
const MODEL_CANDIDATES = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'] as const;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          options: {
            type: 'array',
            items: { type: 'string' },
          },
          correct: { type: 'integer' },
          explanation: { type: 'string' },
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

async function callGeminiExtract(
  apiKey: string,
  modelId: string,
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>,
  signal: AbortSignal,
): Promise<{ text: string; finishReason: string | null }> {
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json',
    responseJsonSchema: RESPONSE_SCHEMA,
    temperature: 0.1,
    maxOutputTokens: 32768,
  };
  if (modelId === 'gemini-3.8-flash' || modelId === 'gemini-3.6-flash') {
    generationConfig.thinkingConfig = { thinkingLevel: 'LOW' };
  }

  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig,
        }),
        cache: 'no-store',
        signal,
      },
    );
  } catch (error) {
    const isAbort = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
    throw new LearningError(
      isAbort ? 504 : 503,
      isAbort
        ? 'Question extraction timed out. Try a smaller file or retry.'
        : 'Could not reach the question extraction service. Please retry.',
    );
  }

  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    const msg = typeof payload?.error?.message === 'string' ? payload.error.message : '';
    console.error('Question import Gemini HTTP error', { modelId, status: res.status, msg: msg.slice(0, 160) });
    if (res.status === 401 || res.status === 403) {
      throw new LearningError(503, 'GEMINI_API_KEY was rejected by the AI provider. Check the production key.');
    }
    if (res.status === 429) {
      throw new LearningError(429, 'AI extraction rate limit reached. Wait 30 seconds and retry.');
    }
    throw new LearningError(res.status >= 500 ? 503 : 422, msg || `Extraction failed (HTTP ${res.status}).`);
  }

  const data = await res.json().catch(() => null);
  const candidate = data?.candidates?.[0];
  const text = candidate?.content?.parts?.map((p: { text?: string }) => p?.text || '').join('') || '';
  const finishReason = typeof candidate?.finishReason === 'string' ? candidate.finishReason : null;
  if (!text) {
    throw new LearningError(422, 'No readable questions were returned from this file.');
  }
  return { text, finishReason };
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

  let parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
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
    parts = [{ text: `${instruction}\n\nDOCUMENT TEXT:\n"""\n${text.slice(0, 120_000)}\n"""` }];
  } else {
    parts = [
      {
        inlineData: {
          mimeType: PDF_MIME,
          data: bytes.toString('base64'),
        },
      },
      { text: instruction },
    ];
  }

  const linkedSignal = AbortSignal.any([signal, AbortSignal.timeout(95_000)]);
  let extracted: { text: string; finishReason: string | null } | null = null;
  let lastError: LearningError | null = null;

  for (const modelId of MODEL_CANDIDATES) {
    try {
      extracted = await callGeminiExtract(apiKey, modelId, parts, linkedSignal);
      break;
    } catch (error) {
      lastError = error instanceof LearningError
        ? error
        : new LearningError(503, 'Question extraction failed unexpectedly. Please retry.');
      if (lastError.status === 401 || lastError.status === 403 || signal.aborted) {
        throw lastError;
      }
    }
  }

  if (!extracted) {
    throw lastError ?? new LearningError(503, 'Question extraction failed. Please retry.');
  }

  let parsed: { questions?: unknown[] } | unknown[];
  try {
    parsed = JSON.parse(extracted.text);
  } catch {
    throw new LearningError(
      502,
      extracted.finishReason === 'MAX_TOKENS'
        ? 'This file has too many questions for one extraction pass. Split it into smaller batches and retry.'
        : 'Could not parse extracted questions from the uploaded file. Try a cleaner format.',
    );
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
