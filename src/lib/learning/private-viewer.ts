import 'server-only';
import { pagePath, ownedDocument, previewBucket } from './private-documents';
import { failure, json, LearningError, studentContext } from './server';
import { streamPreview } from './preview-stream';

export async function privatePreview(request: Request, id: string, page?: string) {
  try {
    const { db, profile } = await studentContext(true);
    const doc = await ownedDocument(db, profile.id, id);
    if (doc.status !== 'ready' || !doc.lease_token)
      throw new LearningError(409, 'This document is still being processed or failed processing.');
    if (page === undefined) {
      const kind = doc.title.split('.').at(-1)?.toLowerCase();
      return json({ id, title: doc.title, kind, pageCount: doc.page_count, version: doc.id, attribution: 'Private document', protected: false });
    }
    const number = Number(page);
    if (new URL(request.url).searchParams.get('version') !== doc.id)
      throw new LearningError(409, 'Reload the document preview.');
    if (!Number.isInteger(number) || number < 1 || number > doc.page_count)
      throw new LearningError(404, 'Page not found.');
    return await streamPreview(db, previewBucket, pagePath(doc.id, doc.lease_token, number), request.signal);
  } catch (error) {
    return failure(error);
  }
}
