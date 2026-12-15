import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { startTeachBackSession } from '@/lib/guide/teachback-server';

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const input = await body(request, 1024);
    const topicId = typeof input.topicId === 'string' ? input.topicId.trim() : '';
    if (!topicId) throw new LearningError(400, 'topicId is required.');
    return json(await startTeachBackSession(context, topicId));
  } catch (error) {
    return failure(error);
  }
}
