import { randomUUID } from 'node:crypto';
import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { generateFullDocumentExplanation, getFullDocumentExplanation } from '@/lib/guide/explain-server';

export const maxDuration = 60;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const context = await studentContext();
    return json(await getFullDocumentExplanation(context, id));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    mutationOrigin(request);
    const { id } = await params;
    const context = await studentContext();
    const input = await body(request, 4096).catch(() => ({} as Record<string, unknown>));
    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();
    const followUpQuestion =
      typeof input.followUpQuestion === 'string' ? input.followUpQuestion : undefined;

    return json(
      await generateFullDocumentExplanation(context, id, requestId, request.signal, followUpQuestion),
    );
  } catch (error) {
    return failure(error);
  }
}
