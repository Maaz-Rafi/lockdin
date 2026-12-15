import { randomUUID } from 'node:crypto';
import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { reviewMistakeItem } from '@/lib/guide/mistakes-server';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    mutationOrigin(request);
    const { id } = await params;
    const context = await studentContext();
    const input = await body(request, 1024);
    const outcome = typeof input.outcome === 'string' ? input.outcome : '';
    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();
    return json(await reviewMistakeItem(context, id, outcome, requestId));
  } catch (error) {
    return failure(error);
  }
}
