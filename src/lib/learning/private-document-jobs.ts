import 'server-only';
import { body, failure, json, LearningError, workerContext } from './server';
import { originalBucket, originalPath, pagePath, previewBucket, privateFormats, removeDocumentObjects } from './private-documents';
import { studyUuid } from './study-sources';

const maxPages = 300;
const errors = ['conversion_failed', 'invalid_file', 'too_large', 'too_many_pages', 'worker_timeout', 'upload_failed'];

export async function privateDocumentJob(request: Request, action: string) {
  try {
    const { db } = await workerContext(request);
    const input = await body(request, 2800000);
    const documents = db.from('study_personal_documents');
    if (action === 'claim') {
      const expired = await documents.select('id,user_id,status').in('status', ['uploading', 'deleted'])
        .lt('purge_after', new Date().toISOString()).order('purge_after').limit(2);
      if (expired.error) throw new Error();
      for (const doc of expired.data) {
        try {
          await removeDocumentObjects(db, doc.user_id, doc.id);
          await db.from('study_personal_documents').delete().eq('id', doc.id).eq('status', doc.status);
        } catch {
          // Keep the tombstone so the next poll retries removal.
        }
      }
      const supported = Array.isArray(input.supportedMimes) ? input.supportedMimes : [];
      const mimes = [...new Set(Object.values(privateFormats))].filter(mime => supported.includes(mime));
      const { data, error } = await db.rpc('claim_study_document', { p_mimes: mimes });
      if (error) throw new Error();
      const doc = data?.[0];
      if (!doc) return json({ job: null });
      const original = await db.storage.from(originalBucket).createSignedUrl(originalPath(doc.user_id, doc.id), 900);
      if (original.error) throw new Error();
      return json({ job: {
        id: doc.id, lease: doc.lease_token, fileSize: doc.file_size, mimeType: doc.mime_type,
        originalUrl: original.data.signedUrl, maxPages, maxEdge: 1700, private: true,
      } });
    }
    const id = String(input.jobId || '');
    const lease = String(input.lease || '');
    if (!studyUuid.test(id) || !studyUuid.test(lease)) throw new LearningError(400, 'Invalid job or lease.');
    const current = await documents.select('id').eq('id', id).eq('lease_token', lease)
      .eq('status', 'processing').gt('lease_until', new Date().toISOString()).maybeSingle();
    if (current.error) throw new Error();
    if (!current.data) throw new LearningError(409, 'Document lease expired or was removed.');
    const storage = db.storage.from(previewBucket);
    if (action === 'tickets') {
      const pages = input.pages;
      if (!Array.isArray(pages) || !pages.length || pages.length > 50 ||
          pages.some(page => !Number.isInteger(page) || page < 1 || page > maxPages))
        throw new LearningError(400, 'Invalid preview pages.');
      const tickets = await Promise.all(pages.map(async page => {
        const result = await storage.createSignedUploadUrl(pagePath(id, lease, page), { upsert: true });
        if (result.error) throw new Error();
        return { page, url: result.data.signedUrl };
      }));
      return json({ tickets });
    }
    if (action === 'fail') {
      const reason = String(input.reason);
      const result = await documents.update({ status: 'failed', error: errors.includes(reason) ? reason : 'conversion_failed' })
        .eq('id', id).eq('lease_token', lease).eq('status', 'processing').gt('lease_until', new Date().toISOString());
      if (result.error) throw new Error();
      return json({ success: true });
    }
    if (action !== 'complete') throw new LearningError(404, 'Unknown worker operation.');
    const pages = input.pages;
    const chunks = input.chunks;
    if (!Array.isArray(pages) || !pages.length || pages.length > maxPages ||
        pages.some((page, i) => page?.page_number !== i + 1) ||
        !Array.isArray(chunks) || chunks.length > 3000 ||
        chunks.some((chunk, i) => chunk?.chunk_index !== i || !Number.isInteger(chunk.page_number) ||
          chunk.page_number < 1 || chunk.page_number > pages.length || typeof chunk.content !== 'string' ||
          !chunk.content.trim() || chunk.content.length > 10000))
      throw new LearningError(400, 'Invalid processed document.');
    const objects = await storage.list(`${id}/${lease}`, { limit: maxPages });
    if (objects.error) throw new Error();
    const uploaded = new Set(objects.data.filter(file => Number(file.metadata?.size) > 0).map(file => file.name));
    if (pages.some(page => !uploaded.has(`${String(page.page_number).padStart(4, '0')}.jpg`)))
      throw new LearningError(409, 'The preview is incomplete.');
    const complete = await db.rpc('complete_study_document', { p_id: id, p_lease: lease, p_pages: pages.length, p_chunks: chunks });
    if (complete.error || !complete.data) throw new LearningError(409, 'The document lease changed before completion.');
    return json({ success: true });
  } catch (error) {
    return failure(error);
  }
}
