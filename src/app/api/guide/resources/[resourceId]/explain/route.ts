import { randomUUID } from 'node:crypto';
import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { generateSlideExplanation, getSlideExplanation } from '@/lib/guide/explain-server';

export const maxDuration = 60;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ resourceId: string }> },
) {
  try {
    const { resourceId } = await params;
    const context = await studentContext();
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') || '1');
    const mode = url.searchParams.get('mode') || 'eli5';
    return json(await getSlideExplanation(context, resourceId, page, mode));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ resourceId: string }> },
) {
  try {
    mutationOrigin(request);
    const { resourceId } = await params;
    const context = await studentContext();
    const input = await body(request, 2048);
    const page = Number(input.page || 1);
    const mode = typeof input.mode === 'string' ? input.mode : 'eli5';
    const requestId =
      typeof input.requestId === 'string' && input.requestId.trim()
        ? input.requestId.trim()
        : randomUUID();
    return json(
      await generateSlideExplanation(context, resourceId, page, mode, requestId, request.signal),
    );
  } catch (error) {
    return failure(error);
  }
}
