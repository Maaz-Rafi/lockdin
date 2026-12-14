import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { adminContext, body, failure, json, LearningError, rateLimit, studentContext } from './server';
import { logActivity } from './activity-log';
import { serveWatermarkedPdf } from './watermarks-server';
import { matchesSyllabusFormat } from './syllabus-document-formats.mjs';

const bucket = 'syllabus-documents';
const limit = 20 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const formats: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  txt: 'text/plain',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const objectPath = (id: string, kind: string) => `${id}/syllabus.${kind}`;

async function revisionFor(db: SupabaseClient, id: string, published = false) {
  if (!uuid.test(id)) throw new LearningError(404, 'Syllabus not found.');
  const query = db.from('syllabus_revisions')
    .select('status,subject_id,exam_type,document_id,subject:subjects!inner(status)').eq('id', id);
  if (published) query.eq('status', 'published').eq('subject.status', 'published');
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error('Syllabus lookup failed.');
  if (!data) throw new LearningError(404, 'Syllabus not found.');
  return data;
}

export async function manageSyllabusDocument(request: Request, id: string) {
  try {
    const { db, actor } = await adminContext(request);
    const revision = await revisionFor(db, id);
    if (revision.status !== 'draft') throw new LearningError(409, 'Create a draft revision to change the document.');
    const input = await body(request);
    const storage = db.storage.from(bucket);
    if (input.action === 'upload') {
      const name = typeof input.fileName === 'string'
        ? input.fileName.trim().replace(/[\\/\p{C}]/gu, '_').toWellFormed() : '';
      const size = input.fileSize;
      const kind = name.split('.').pop()?.toLowerCase() ?? '';
      const mimeType = Object.hasOwn(formats, kind) ? formats[kind] : '';
      if (!name.includes('.') || name.length > 180 || !mimeType ||
          typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1 || size > limit) {
        throw new LearningError(400, 'Choose a PDF, DOCX, ODT, TXT, PPTX or XLSX file up to 20 MB.');
      }
      if (input.confirmed !== true) throw new LearningError(400, 'Confirm that students may download the document.');
      await rateLimit(db, `syllabus-upload:${actor}`, 12);
      const documentId = randomUUID();
      const path = objectPath(documentId, kind);
      const { data: ticket, error: signError } = await storage.createSignedUploadUrl(path, { upsert: false });
      if (signError || !ticket) throw new Error('Upload ticket could not be issued.');
      const { error } = await db.from('syllabus_documents').insert({
        id: documentId, upload_revision_id: id, subject_id: revision.subject_id,
        exam_type: revision.exam_type, previous_document_id: revision.document_id,
        file_name: name, file_size: size, file_kind: kind, authorized_by: actor,
      });
      if (error) throw new Error('Upload could not be registered.');
      return json({ documentId, path, token: ticket.token, mimeType });
    }
    if (input.action !== 'complete' && input.action !== 'remove') throw new LearningError(400, 'Invalid document action.');
    const documentId = input.documentId;
    if (typeof documentId !== 'string' || !uuid.test(documentId)) throw new LearningError(400, 'Invalid document ID.');
    if (input.action === 'complete' && revision.document_id === documentId) return json({ success: true });
    let expected = documentId;
    if (input.action === 'complete') {
      const { data: document, error } = await db.from('syllabus_documents')
        .select('file_kind,file_size,previous_document_id,verified_at')
        .eq('id', documentId).eq('upload_revision_id', id).eq('authorized_by', actor).maybeSingle();
      if (error) throw new Error('Upload could not be checked.');
      if (!document || document.verified_at || document.previous_document_id !== revision.document_id) {
        throw new LearningError(409, 'This upload is no longer current. Start a new upload.');
      }
      expected = document.previous_document_id;
      const path = objectPath(documentId, document.file_kind);
      const { data: info, error: infoError } = await storage.info(path);
      if (infoError || !info) throw new LearningError(409, 'The file upload did not finish. Try again.');
      if (Number(info.size ?? info.metadata?.size) !== document.file_size) {
        throw new LearningError(400, 'The stored file size does not match the upload.');
      }
      const { data: file, error: readError } = await storage.download(path);
      if (readError || !file) throw new Error('Uploaded file could not be read.');
      if (file.size !== document.file_size ||
          !matchesSyllabusFormat(Buffer.from(await file.arrayBuffer()), document.file_kind)) {
        throw new LearningError(400, 'The file contents do not match a supported syllabus format.');
      }
    }
    const { data: saved, error } = await db.rpc('set_syllabus_document', {
      p_revision: id, p_document: input.action === 'complete' ? documentId : null, p_expected: expected, p_actor: actor,
    });
    if (error) throw new Error('Document change could not be saved.');
    if (!saved) throw new LearningError(409, 'The draft or its attachment changed. Refresh before trying again.');
    return json({ success: true });
  } catch (error) {
    return failure(error);
  }
}

export async function downloadSyllabusDocument(request: Request, id: string, admin = false) {
  try {
    const adminCtx = admin ? await adminContext(request) : null;
    const studentCtx = admin ? null : await studentContext();
    const db = adminCtx?.db ?? studentCtx!.db;
    const revision = await revisionFor(db, id, !admin);
    if (!revision.document_id) throw new LearningError(404, 'No syllabus document is available.');
    const { data: document, error } = await db.from('syllabus_documents').select('id,file_name,file_kind')
      .eq('id', revision.document_id).not('verified_at', 'is', null).maybeSingle();
    if (error) throw new Error('Document lookup failed.');
    if (!document) throw new LearningError(404, 'No syllabus document is available.');
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(90000)]);
    if (studentCtx && String(document.file_kind).toLowerCase() === 'pdf') {
      return await serveWatermarkedPdf({
        db,
        profile: studentCtx.profile,
        sourceBucket: bucket,
        sourcePath: objectPath(document.id, document.file_kind),
        sourceId: document.id,
        versionOrChecksum: document.id,
        downloadName: String(document.file_name),
        signal,
        metadata: { subjectId: revision.subject_id, purpose: 'syllabus' },
      });
    }
    const result = await db.storage.from(bucket).download(objectPath(document.id, document.file_kind), {}, { signal }).asStream();
    if (result.error || !result.data) throw new LearningError(503, 'The syllabus document is temporarily unavailable.');
    const name = String(document.file_name);
    const encoded = encodeURIComponent(name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
    if (studentCtx) {
      await logActivity(db, {
        userId: studentCtx.profile.id,
        feature: 'notes_download',
        action: 'download:syllabus',
        status: 'completed',
        summary: `Downloaded ${name}`,
        metadata: { resourceId: document.id, resourceTitle: name, fileKind: document.file_kind, subjectId: revision.subject_id },
      });
    }
    return new Response(result.data, { headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encoded}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) {
    return failure(error);
  }
}
