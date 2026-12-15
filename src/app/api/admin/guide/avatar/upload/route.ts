import { adminContext, failure, json, LearningError } from '@/lib/learning/server';
import { uploadAvatarAsset } from '@/lib/guide/avatar-server';

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const form = await request.formData();
    const stateKey = String(form.get('stateKey') || '').trim();
    const file = form.get('file');
    if (!(file instanceof File)) {
      throw new LearningError(400, 'Select a WebP image file to upload.');
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const asset = await uploadAvatarAsset(db, actor, {
      stateKey,
      filename: file.name,
      mimeType: file.type,
      bytes,
    });
    return json({ asset });
  } catch (error) {
    return failure(error);
  }
}
