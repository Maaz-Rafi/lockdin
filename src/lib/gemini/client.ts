import 'server-only';
// ============================================
// LOCKD.IN — Gemini AI Service
// Handles structured question generation, syllabus alignment,
// token monitoring, and unconfigured fallback states.
// ============================================

import { GoogleGenerativeAI } from '@google/generative-ai';
import { Difficulty } from '@/types';

const API_KEY = process.env.GEMINI_API_KEY || '';
const MODEL_NAME = process.env.GEMINI_MODEL || 'gemini-3.8-flash';

export interface GenerationRequest {
  subjectName: string;
  topicName: string;
  difficulty: Difficulty;
  count: number;
  sourceText?: string;
}

export interface GeneratedQuestionResult {
  question_text: string;
  options: string[];
  correct_answer: number;
  explanation: string;
  difficulty: Difficulty;
}

export interface GeminiServiceStatus {
  isConfigured: boolean;
  model: string;
}

/** Check if Gemini API is available */
export function getGeminiStatus(): GeminiServiceStatus {
  const isConfigured = Boolean(API_KEY && API_KEY !== 'your-gemini-api-key-here');
  return {
    isConfigured,
    model: MODEL_NAME,
  };
}

/**
 * Generates verified multiple choice questions using Gemini structured output.
 * If API key is not configured, returns clear notification without crashing.
 */
export async function generateQuestionsWithGemini(
  req: GenerationRequest,
  reserve: (prompt: string, output: number) => Promise<void>
): Promise<{ success: boolean; questions: GeneratedQuestionResult[]; error?: string }> {
  const status = getGeminiStatus();
  if (!status.isConfigured) {
    return {
      success: false,
      questions: [],
      error: 'GEMINI_API_UNCONFIGURED: Add GEMINI_API_KEY to your .env.local file to enable live AI question generation.',
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(API_KEY);
    const model = genAI.getGenerativeModel({
      model: MODEL_NAME,
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: 6500,
        temperature: 0.3, // Lower temperature for factual exam rigor
      },
    });

    const prompt = `You are a university professor creating rigorous multiple-choice questions for 1st-year Bachelor of Business Administration (BBA) students at TAPMI Bengaluru, India.

Subject: ${req.subjectName}
Topic: ${req.topicName}
Target Difficulty: ${req.difficulty}
Number of questions needed: ${req.count}

${req.sourceText ? `Ground your questions EXCLUSIVELY in the following authorized course excerpt:\n"""\n${req.sourceText}\n"""\n` : `Create syllabus-aligned academic questions according to standard university BBA standards for ${req.subjectName}.`}

RULES:
1. Provide EXACTLY 4 plausible, distinct choices for every question. No "All of the above" or "None of the above".
2. Only ONE choice is strictly correct.
3. The "correct_answer" must be the 0-based integer index (0, 1, 2, or 3) of the correct choice in the "options" array.
4. Provide a thorough, pedagogical explanation explaining WHY the correct option is right and the others are incorrect.
5. Difficulty must be exactly: "${req.difficulty}".

Respond with a JSON array strictly following this schema:
[
  {
    "question_text": "Clear, precise scenario or conceptual question",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correct_answer": 0,
    "explanation": "Detailed rationale"
  }
]`;

    await reserve(prompt, 6500);
    const result = await model.generateContent(prompt);
    const responseText = result.response.text();
    const parsed = JSON.parse(responseText);

    if (!Array.isArray(parsed)) {
      throw new Error('Invalid AI response format: expected JSON array');
    }

    // Validate each generated question
    const validatedQuestions: GeneratedQuestionResult[] = [];
    for (const item of parsed) {
      if (
        typeof item.question_text === 'string' &&
        Array.isArray(item.options) &&
        item.options.length === 4 &&
        typeof item.correct_answer === 'number' &&
        item.correct_answer >= 0 &&
        item.correct_answer <= 3 &&
        typeof item.explanation === 'string'
      ) {
        validatedQuestions.push({
          question_text: item.question_text.trim(),
          options: item.options.map((opt: unknown) => String(opt).trim()),
          correct_answer: item.correct_answer,
          explanation: item.explanation.trim(),
          difficulty: req.difficulty,
        });
      }
    }

    return {
      success: true,
      questions: validatedQuestions,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown Gemini error';
    return {
      success: false,
      questions: [],
      error: `Gemini generation failed: ${message}`,
    };
  }
}

