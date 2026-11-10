import {
  adminContext,
  body,
  failure,
  json,
  LearningError,
  audit,
} from '@/lib/learning/server';
import { resourceFile } from '@/lib/learning/files';
export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request);
    const id = String(input.resourceId || '');
    if (!id) throw new LearningError(400, 'Resource ID is required.');
    if (input.action === 'toggle_ai') {
      if (typeof input.is_ai_enabled !== 'boolean')
        throw new LearningError(400, 'Choose an AI access state.');
      const { error } = await db
        .from('resources')
        .update({ is_ai_enabled: input.is_ai_enabled })
        .eq('id', id);
      if (error) throw new Error();
      await audit(db, actor, 'toggle-ai', 'resources', id);
      return json({ success: true });
    }
    return resourceFile(
      new Request(request.url, {
        method: 'POST',
        headers: request.headers,
        body: '{}',
      }),
      id,
      'reprocess',
    );
  } catch (error) {
    return failure(error);
  }
}
