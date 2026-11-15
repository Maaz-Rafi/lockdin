
import { randomUUID } from 'node:crypto';
import { aiOperation } from '@/lib/ai/gateway';
import { requireSyntheticAI } from '@/lib/billing/ai';
import { generateQuestionsWithGemini } from '@/lib/gemini/client';
import { adminContext, body, failure, json, LearningError, rateLimit } from '@/lib/learning/server';

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    requireSyntheticAI();
    await rateLimit(db, 'billing-legacy-question:' + actor, 4, 3600);
    const input = await body(request, 12_000);
    const { subjectName, topicName, sourceText } = input;
    const difficulty = input.difficulty ?? 'medium';
    const count = Number(input.count ?? 5);
    if (typeof subjectName !== 'string' || !subjectName.trim() || subjectName.length > 100 ||
      typeof topicName !== 'string' || !topicName.trim() || topicName.length > 100 ||
      (sourceText !== undefined && (typeof sourceText !== 'string' || sourceText.length > 8000)) ||
      (difficulty !== 'easy' && difficulty !== 'medium' && difficulty !== 'hard') ||
      !Number.isSafeInteger(count) || count < 1 || count > 15) {
      throw new LearningError(400, 'Check the subject, topic, difficulty and count.');
    }
    const operation = aiOperation(db, null, 'admin', randomUUID(), actor);
    const result = await generateQuestionsWithGemini({ subjectName, topicName, difficulty, count, sourceText }, operation, request.signal);
    if (result.success && result.questions.length) await operation.complete();
    return result.success ? json(result) : json({ success: false, error: 'AI questions could not be prepared.' }, 503);
  } catch (error) {
    return failure(error);
  }
}

