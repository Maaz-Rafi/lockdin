import { randomUUID } from 'node:crypto';
import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import {
  generateTopicExamQuestionsDraft,
  getTopicExamQuestions,
} from '@/lib/guide/content-server';

export const maxDuration = 60;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  try {
    const { topicId } = await params;
    const context = await studentContext();
    return json(await getTopicExamQuestions(context, topicId));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  try {
    mutationOrigin(request);
    const { topicId } = await params;
    const context = await studentContext();
    const input = await body(request, 1024);
    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();
    return json(await generateTopicExamQuestionsDraft(context, topicId, requestId, request.signal));
  } catch (error) {
    return failure(error);
  }
}
