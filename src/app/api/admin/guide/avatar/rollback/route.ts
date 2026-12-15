import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { rollbackAvatarManifest } from '@/lib/guide/avatar-server';

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 1024)) as Record<string, unknown>;
    const versionId = typeof input.versionId === 'string' ? input.versionId : '';
    if (!versionId) throw new LearningError(400, 'versionId is required.');
    return json({ settings: await rollbackAvatarManifest(db, actor, versionId) });
  } catch (error) {
    return failure(error);
  }
}
