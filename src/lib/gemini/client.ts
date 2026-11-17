import 'server-only';
// ============================================
// LOCKD.IN — Gemini AI Service
// Handles structured question generation, syllabus alignment,
// token monitoring, and unconfigured fallback states.
// ============================================

import { aiOperation } from '@/lib/ai/gateway';
import { provider, providerStatus } from '@/lib/ai/provider';
import { Difficulty } from '@/types';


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
  return providerStatus();
}

/**
 * Generates verified multiple choice questions using Gemini structured output.
 * If API key is not configured, returns clear notification without crashing.
 */
export async function generateQuestionsWithGemini(
  req: GenerationRequest,
  operation: ReturnType<typeof aiOperation>,
  signal: AbortSignal
): Promise<{ success: boolean; questions: GeneratedQuestionResult[]; error?: string }> {
  const status = getGeminiStatus();
  if (!status.isConfigured) {
    return {
      success: false,
      questions: [],
      error: provider() === 'openai'
        ? 'AI_UNCONFIGURED: Live OpenAI question generation is not currently enabled for this environment.'
        : 'GEMINI_API_UNCONFIGURED: Add GEMINI_API_KEY to your .env.local file to enable live AI question generation.',
    };
  }

  try {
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

    const openai=provider()==='openai';
    const result = await operation.generate('admin-questions', {
      prompt:openai?prompt+'\nWrap the array in a JSON object under the key "questions".':prompt,
      maxOutputTokens: 6500, fallback: false,
      ...(openai?{responseSchema:{type:'object',properties:{questions:{type:'array',items:{type:'object',
        properties:{question_text:{type:'string'},options:{type:'array',items:{type:'string'}},
          correct_answer:{type:'integer'},explanation:{type:'string'}}}}}}}:{}),
    }, { signal });
    const decoded=JSON.parse(result.text);
    const parsed=openai?decoded.questions:decoded;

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
  } catch {
    return {
      success: false,
      questions: [],
      error: 'AI questions could not be prepared.',
    };
  }
}

