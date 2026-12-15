import { randomUUID } from 'node:crypto';
import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { respondTeachBackTurn } from '@/lib/guide/teachback-server';

export const maxDuration = 60;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    mutationOrigin(request);
    const { sessionId } = await params;
    const context = await studentContext();
    const input = await body(request, 8192);
    const answer = typeof input.answer === 'string' ? input.answer : '';
    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();
    return json(await respondTeachBackTurn(context, sessionId, answer, requestId, request.signal));
  } catch (error) {
    return failure(error);
  }
}
