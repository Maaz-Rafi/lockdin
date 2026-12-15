import { body, failure, json, LearningError, mutationOrigin, studentContext } from '@/lib/learning/server';
import { updateMistakeItemStatus } from '@/lib/guide/mistakes-server';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    mutationOrigin(request);
    const { id } = await params;
    const context = await studentContext();
    const input = await body(request, 512);
    const status = input.status === 'dismissed' || input.status === 'due' ? input.status : null;
    if (!status) throw new LearningError(400, 'Choose dismissed or due.');
    return json({ item: await updateMistakeItemStatus(context, id, status) });
  } catch (error) {
    return failure(error);
  }
}
