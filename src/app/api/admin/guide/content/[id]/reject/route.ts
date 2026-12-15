import { adminContext, body, failure, json } from '@/lib/learning/server';
import { reviewContentItem } from '@/lib/guide/admin-content-pipeline';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { db, actor } = await adminContext(request);
    const { id } = await context.params;
    const input = (await body(request, 4096).catch(() => ({}))) as { title?: string; content?: string };
    const item = await reviewContentItem(db, actor, id, 'rejected', input);
    return json({ item });
  } catch (error) {
    return failure(error);
  }
}
