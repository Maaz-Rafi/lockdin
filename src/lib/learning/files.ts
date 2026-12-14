import 'server-only';
import { after } from 'next/server';
import { previewHeaders, streamPreview } from './preview-stream';
import { randomUUID } from 'node:crypto';
import {
  adminContext,
  allowedResource,
  audit,
  body,
  failure,
  json,
  LearningError,
  rateLimit,
  studentContext,
} from './server';
import { canPreview } from './policy.mjs';
import { documentLimits } from './limits.mjs';
import { canDownloadProfessor, isMaterialCategory } from './materials.mjs';
import { storedObjectMatches } from './material-admin';
import { triggerProductionWorker } from './trigger-worker';
import { logActivity } from './activity-log';
import {
  applyPreviewWatermarkToImageBuffer,
  serveWatermarkedPdf,
  studentDisplayForWatermark,
} from './watermarks-server';
import { isPdfPayload } from './watermarks.mjs';

export async function resourceFile(
  request: Request,
  id: string,
  action: string,
) {
  try {
    const { db, actor } = await adminContext(request);
    const { data: resource, error } = await db
      .from('resources')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error || !resource) throw new LearningError(404, 'Resource not found.');
    if (action === 'original' && request.method === 'GET') {
      const { data: version } = await db
        .from('resource_versions')
        .select('original_path,file_name')
        .eq('id', resource.active_version_id || resource.pending_version_id)
        .maybeSingle();
      if (!version) throw new LearningError(404, 'No original uploaded.');
      const { data, error } = await db.storage
        .from('learning-originals')
        .createSignedUrl(version.original_path, 60, {
          download: version.file_name,
        });
      if (error) throw new Error();
      await audit(db, actor, 'download-original', 'resources', id);
      return new Response(null, {
        status: 302,
        headers: {
          Location: data.signedUrl,
          'Cache-Control': 'private, no-store',
          'Referrer-Policy': 'no-referrer',
        },
      });
    }
    if (request.method !== 'POST')
      throw new LearningError(405, 'Method not allowed.');
    const input = await body(request);
    if (action === 'reprocess') {
      if (resource.pending_version_id)
        throw new LearningError(
          409,
          'Finish or retry the current upload before reprocessing.',
        );
      const { data: source } = await db
        .from('resource_versions')
        .select('*')
        .eq('id', resource.active_version_id)
        .maybeSingle();
      if (!source)
        throw new LearningError(409, 'Upload and process an original first.');
      const next = randomUUID(),
        path = `${id}/${next}/original.${resource.file_kind}`;
      const { error: ve } = await db.from('resource_versions').insert({
        id: next,
        resource_id: id,
        original_path: path,
        file_name: source.file_name,
        mime_type: source.mime_type,
        file_size: source.file_size,
        status: 'queued',
        permission: source.permission ?? null,
      });
      if (ve) throw new Error();
      const { error: ce } = await db.storage
        .from('learning-originals')
        .copy(source.original_path, path);
      if (ce) {
        await db.from('resource_versions').delete().eq('id', next);
        throw new LearningError(
          503,
          'Original could not be queued. The current preview remains available.',
        );
      }
      const { error: re } = await db
        .from('resources')
        .update({ pending_version_id: next })
        .eq('id', id);
      if (re) throw new Error();
      const { error: je } = await db
        .from('resource_jobs')
        .insert({ version_id: next });
      if (je) throw new Error();
      after(async () => {
        await triggerProductionWorker();
      });
      await audit(db, actor, 'reprocess', 'resources', id);
      return json({ success: true, indexing_status: 'queued' });
    }
    if (action === 'upload') {
      if (isMaterialCategory(resource.category))
        throw new LearningError(
          409,
          'Use Replace file in the materials manager to record permission for the new version.',
        );
      const limits = documentLimits();
      if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id))
        throw new LearningError(400, 'Invalid resource ID.');
      const name = String(input.fileName || '').replace(/[\\/\x00-\x1f]/g, '_'),
        size = Number(input.fileSize);
      const kind = name.toLowerCase().endsWith('.pptx')
        ? 'pptx'
        : name.toLowerCase().endsWith('.pdf')
          ? 'pdf'
          : null;
      if (
        !kind ||
        kind !== resource.file_kind ||
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > limits.maxUploadBytes ||
        name.length > 240
      )
        throw new LearningError(
          400,
          `Choose a matching PDF or PPTX file no larger than ${limits.maxUploadMb} MB.`,
        );
      const versionId = randomUUID(),
        path = `${id}/${versionId}/original.${kind}`;
      const { error: ve } = await db.from('resource_versions').insert({
        id: versionId,
        resource_id: id,
        original_path: path,
        file_name: name,
        mime_type:
          kind === 'pdf'
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        file_size: size,
      });
      if (ve) throw new Error();
      const { error: re } = await db
        .from('resources')
        .update({ pending_version_id: versionId })
        .eq('id', id);
      if (re) throw new Error();
      const { data, error } = await db.storage
        .from('learning-originals')
        .createSignedUploadUrl(path, { upsert: false });
      if (error) throw new Error();
      await audit(db, actor, 'upload-ticket', 'resources', id);
      return json({ versionId, path, token: data.token });
    }
    const versionId = String(
      input.versionId || resource.pending_version_id || '',
    );
    const { data: version, error: ve } = await db
      .from('resource_versions')
      .select('*')
      .eq('id', versionId)
      .eq('resource_id', id)
      .maybeSingle();
    const alreadyActive =
      action === 'complete-upload' &&
      version?.status === 'ready' &&
      resource.active_version_id === versionId &&
      resource.status !== 'archived';
    if (
      ve ||
      !version ||
      (resource.pending_version_id !== versionId && !alreadyActive)
    )
      throw new LearningError(
        409,
        'This upload was replaced by a newer upload. Refresh the resource.',
      );
    if (action === 'complete-upload') {
      if (!['uploading', 'queued'].includes(version.status))
        return json({ success: true, status: version.status });
      const { data: info, error: ie } = await db.storage
        .from('learning-originals')
        .info(version.original_path);
      if (
        ie ||
        version.file_size > documentLimits().maxUploadBytes ||
        !storedObjectMatches(info, version)
      )
        throw new LearningError(
          400,
          'The stored upload is missing, incomplete, or has the wrong file type. Retry this file.',
        );
      const { data: status, error } = await db.rpc('queue_chapter_material', {
        p_id: id,
        p_version: versionId,
        p_actor: actor,
      });
      if (error)
        throw new LearningError(
          409,
          'The upload could not be queued. Refresh and retry this file.',
        );
      after(async () => {
        await triggerProductionWorker();
      });
      return json({
        success: true,
        status,
        publishRequested: version.publish_requested,
      });
    }
    if (action === 'retry') {
      const { data: job } = await db
        .from('resource_jobs')
        .select('*')
        .eq('version_id', versionId)
        .maybeSingle();
      if (
        !job ||
        (job.status !== 'failed' &&
          !(
            job.status === 'processing' &&
            Date.parse(job.lease_expires_at) < Date.now()
          ))
      )
        throw new LearningError(
          409,
          'Only failed or expired processing jobs can be retried.',
        );
      const { error } = await db
        .from('resource_jobs')
        .update({
          status: 'queued',
          attempts: 0,
          error: '',
          lease_token: null,
          lease_expires_at: null,
        })
        .eq('id', job.id)
        .eq('status', job.status);
      if (error) throw new Error();
      await db
        .from('resource_versions')
        .update({ status: 'queued' })
        .eq('id', versionId);
      after(async () => {
        await triggerProductionWorker();
      });
      await audit(db, actor, 'retry', 'resources', id);
      return json({ success: true });
    }
    throw new LearningError(404, 'Unknown file operation.');
  } catch (error) {
    return failure(error);
  }
}

export async function downloadProfessorOriginal(request: Request, id: string) {
  try {
    const context = await studentContext();
    const resource = await allowedResource(context, id);
    if (resource.category !== 'professor' || !resource.unit_id)
      throw new LearningError(
        403,
        'Original downloads are available only for authorised professor materials.',
      );
    const { data: version, error } = await context.db
      .from('resource_versions')
      .select('id,status,permission,original_path,file_name,mime_type,checksum')
      .eq('resource_id', resource.id)
      .eq('id', resource.active_version_id)
      .maybeSingle();
    if (error)
      throw new LearningError(
        503,
        'Download permission could not be verified.',
      );
    if (!canDownloadProfessor(resource, version))
      throw new LearningError(
        403,
        'The original file has no download permission.',
      );
    if (isPdfPayload(version!.mime_type, version!.file_name)) {
      return await serveWatermarkedPdf({
        db: context.db,
        profile: context.profile,
        sourceBucket: 'learning-originals',
        sourcePath: version!.original_path,
        sourceId: resource.id,
        versionOrChecksum: version!.checksum || version!.id,
        downloadName: version!.file_name,
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(120000)]),
        metadata: { subjectId: resource.subject_id, chapterId: resource.unit_id },
      });
    }
    const { data, error: signingError } = await context.db.storage
      .from('learning-originals')
      .createSignedUrl(version!.original_path, 60);
    if (signingError)
      throw new LearningError(
        503,
        'The original file is temporarily unavailable.',
      );
    const upstream = await fetch(data.signedUrl, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(120000)]),
    });
    if (!upstream.ok || !upstream.body)
      throw new LearningError(
        503,
        'The original file is temporarily unavailable.',
      );
    const filename = version!.file_name.replace(/[^\x20-\x7e]|["\\]/g, '_');
    const encoded = encodeURIComponent(version!.file_name).replace(
      /['()*]/g,
      (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
    );
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'notes_download',
      action: 'download:file',
      status: 'completed',
      summary: `Downloaded ${version!.file_name}`,
      metadata: { resourceId: resource.id, resourceTitle: resource.title, fileKind: resource.file_kind },
    });
    return new Response(upstream.body, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encoded}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return failure(error);
  }
}

const protectedPreview = (category: string) =>
  category === 'premium' ||
  (isMaterialCategory(category) && category !== 'professor');

async function viewerContext(id: string, admin: boolean, page?: number) {
  const context = admin ? null : await studentContext();
  const db = context?.db ?? (await adminContext()).db;
  const [lookup] = await Promise.all([
    db.rpc('course_preview_lookup', { p_id: id, p_page: page ?? null }).maybeSingle(),
    context ? rateLimit(db, `preview:${context.profile.id}`, 360) : Promise.resolve(),
  ]);
  if (lookup.error) throw new LearningError(503, 'Resource access could not be verified.');
  const record = lookup.data as { resource: Record<string, string>; parents_published: boolean;
    version_status: string | null; page_count: number | null; object_path: string | null } | null;
  if (!record) throw new LearningError(404, 'Resource not found.');
  if (context && !canPreview(record.resource, context.paid, record.parents_published === true))
    throw new LearningError(403, 'This resource is unavailable or requires an active subscription.',
      context.paid ? 'RESOURCE_UNAVAILABLE' : 'SUBSCRIPTION_REQUIRED');
  return {
    db, context, ...record,
    watermark: context
      ? studentDisplayForWatermark(context.profile)
      : null,
  };
}
export async function manifest(id: string, admin = false) {
  try {
    const { db, context, resource, version_status, page_count } = await viewerContext(id, admin);
    if (resource.file_kind === 'link')
      throw new LearningError(
        400,
        'This resource is a study link, not an uploaded document.',
      );
    if (version_status !== 'ready' || !page_count)
      throw new LearningError(
        409,
        'Previews are not ready. The local processing worker must finish this document first.',
      );
    if (context) {
      const hourKey = new Date().toISOString().slice(0, 13);
      await logActivity(db, {
        userId: context.profile.id,
        feature: 'notes_vault_view',
        action: 'vault:view',
        status: 'completed',
        summary: `Viewed ${resource.title}`,
        correlationId: `vault:view:${context.profile.id}:${resource.id}:${hourKey}`,
        metadata: {
          resourceId: resource.id,
          resourceTitle: resource.title,
          fileKind: resource.file_kind,
          subjectId: resource.subject_id,
        },
      });
    }
    return json({
      id: resource.id,
      title: resource.title,
      kind: resource.file_kind,
      version: resource.active_version_id,
      pageCount: page_count,
      attribution: resource.source_attribution,
      protected: protectedPreview(resource.category),
    });
  } catch (error) {
    return failure(error);
  }
}
export async function previewPage(
  id: string,
  page: string,
  request: Request,
  admin = false,
) {
  try {
    const number = Number(page);
    if (!Number.isInteger(number) || number < 1 || number > 300)
      throw new LearningError(404, 'Page not found.');
    const { db, resource, watermark, object_path, version_status } = await viewerContext(id, admin, number);
    if (
      new URL(request.url).searchParams.get('version') !==
      resource.active_version_id
    )
      throw new LearningError(409, 'Document updated. Reload the viewer.');
    if (version_status !== 'ready' || !object_path) throw new LearningError(404, 'Page not found.');
    if (!watermark) return await streamPreview(db, 'learning-previews', object_path, request.signal);
    const { data, error: se } = await db.storage
      .from('learning-previews')
      .download(object_path);
    if (se || !data)
      throw new LearningError(503, 'Preview could not be loaded.');
    let image = Buffer.from(await data.arrayBuffer());
    if (watermark) {
      image = Buffer.from(
        await applyPreviewWatermarkToImageBuffer(image, { studentName: watermark }),
      );
    }
    return new Response(new Uint8Array(image), {
      headers: previewHeaders,
    });
  } catch (error) {
    return failure(error);
  }
}
