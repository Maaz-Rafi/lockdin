import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { materialFormats } from './materials.mjs';
import { LearningError } from './server';

export const originalBucket = 'study-private-originals';
export const previewBucket = 'study-private-previews';
export const privateFormats = {
  ...materialFormats,
  jpg: 'image/jpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};
export const documentFields = 'id,title,mime_type,file_size,status,page_count,indexed,error,created_at';
export const documentId = (id: string) => /^document-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? id.slice(9) : null;
export const originalPath = (owner: string, id: string) => `${owner}/${id}`;
export const pagePath = (id: string, lease: string, page: number) => `${id}/${lease}/${String(page).padStart(4, '0')}.jpg`;

export async function ownedDocument(db: SupabaseClient, owner: string, source: string) {
  const id = documentId(source);
  if (!id) throw new LearningError(404, 'Document not found.');
  const { data, error } = await db.from('study_personal_documents')
    .select('id,title,mime_type,file_size,status,page_count,lease_token,created_at')
    .eq('id', id).eq('user_id', owner).neq('status', 'deleted').maybeSingle();
  if (error) throw new Error();
  if (!data) throw new LearningError(404, 'Document not found.');
  return data;
}

export async function removeDocumentObjects(db: SupabaseClient, owner: string, id: string) {
  const previews = db.storage.from(previewBucket);
  const [original, folders] = await Promise.all([
    db.storage.from(originalBucket).remove([originalPath(owner, id)]),
    previews.list(id, { limit: 10 }),
  ]);
  if (original.error || folders.error) throw new Error();
  for (const folder of folders.data) {
    const prefix = `${id}/${folder.name}`;
    const files = await previews.list(prefix, { limit: 300 });
    if (files.error) throw new Error();
    if (files.data.length) {
      const removed = await previews.remove(files.data.map(file => `${prefix}/${file.name}`));
      if (removed.error) throw new Error();
    }
  }
}
