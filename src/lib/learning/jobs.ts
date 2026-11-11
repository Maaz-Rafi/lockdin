import 'server-only';
import { body, failure, json, LearningError, workerContext } from './server';
import { documentLimits } from './limits.mjs';
import { materialFormats } from './materials.mjs';
export async function workerJob(request: Request, action: string) {
  try {
    const { db } = await workerContext(request);
    const input = await body(request, 2800000);
    if (action === 'claim') {
      const worker = String(input.workerId || 'local-worker');
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(worker))
        throw new LearningError(400, 'Invalid worker identity.');
      const allowedMimes = Object.values(materialFormats);
      const mimes = Array.isArray(input.supportedMimes)
        ? [
            ...new Set(
              input.supportedMimes.filter((mime) =>
                allowedMimes.includes(mime),
              ),
            ),
          ]
        : [materialFormats.pdf, materialFormats.pptx];
      const { data: jobs, error } = await db.rpc('claim_resource_job', {
        p_worker: worker,
        p_mimes: mimes,
      });
      if (error) throw new Error();
      const job = jobs?.[0];
      if (!job) return json({ job: null });
      const { data: version, error: ve } = await db
        .from('resource_versions')
        .select('*')
        .eq('id', job.version_id)
        .single();
      if (ve) throw new Error();
      const { data: original, error: se } = await db.storage
        .from('learning-originals')
        .createSignedUrl(version.original_path, 900);
      if (se) throw new Error();
      return json({
        job: {
          id: job.id,
          lease: job.lease_token,
          versionId: version.id,
          resourceId: version.resource_id,
          fileName: version.file_name,
          fileSize: version.file_size,
          mimeType: version.mime_type,
          originalUrl: original.signedUrl,
          maxPages: documentLimits().maxPages,
          maxEdge: 2000,
        },
      });
    }
    const { data: job, error } = await db
      .from('resource_jobs')
      .select('*')
      .eq('id', String(input.jobId || ''))
      .maybeSingle();
    if (
      error ||
      !job ||
      job.status !== 'processing' ||
      job.lease_token !== input.lease ||
      Date.parse(job.lease_expires_at) < Date.now()
    )
      throw new LearningError(409, 'Worker lease expired or replaced.');
    const { data: version } = await db
      .from('resource_versions')
      .select('id,resource_id')
      .eq('id', job.version_id)
      .single();
    if (!version) throw new Error();
    const { data: resource } = await db
      .from('resources')
      .select('pending_version_id,status')
      .eq('id', version.resource_id)
      .single();
    if (
      !resource ||
      resource.pending_version_id !== version.id ||
      resource.status === 'archived'
    )
      throw new LearningError(
        409,
        'Resource version has been superseded or archived.',
      );
    const prefix = `${version.resource_id}/${version.id}/${job.lease_token}`;
    const path = (page: number) =>
      `${prefix}/${String(page).padStart(4, '0')}.jpg`;
    if (action === 'tickets') {
      if (
        !Array.isArray(input.pages) ||
        input.pages.length > 50 ||
        input.pages.some(
          (p) => !Number.isInteger(p) || p < 1 || p > documentLimits().maxPages,
        )
      )
        throw new LearningError(400, 'Invalid preview page numbers.');
      const tickets = await Promise.all(
        input.pages.map(async (page) => {
          const objectPath = path(page);
          const { data, error } = await db.storage
            .from('learning-previews')
            .createSignedUploadUrl(objectPath, { upsert: true });
          if (error) throw new Error();
          return { page, path: objectPath, url: data.signedUrl };
        }),
      );
      return json({ tickets });
    }
    if (action === 'fail') {
      // Never persist raw converter exceptions, URLs, secrets, or document contents.
      const allowed = [
        'conversion_failed',
        'invalid_file',
        'too_large',
        'too_many_pages',
        'worker_timeout',
        'upload_failed',
      ];
      const reason = allowed.includes(String(input.reason))
        ? String(input.reason)
        : 'conversion_failed';
      const { error } = await db
        .from('resource_jobs')
        .update({
          status: 'failed',
          error: reason,
          lease_token: null,
          lease_expires_at: null,
        })
        .eq('id', job.id)
        .eq('lease_token', job.lease_token);
      if (error) throw new Error();
      await db
        .from('resource_versions')
        .update({
          status: 'failed',
          warnings:
            'Processing failed. Check local worker prerequisites and retry.',
        })
        .eq('id', version.id);
      return json({ success: true });
    }
    if (action === 'complete') {
      const pages = input.pages as {
        page_number: number;
        width: number;
        height: number;
      }[];
      const chunks = input.chunks as {
        page_number: number;
        chunk_index: number;
        content: string;
      }[];
      if (
        !Array.isArray(pages) ||
        pages.length < 1 ||
        pages.length > documentLimits().maxPages ||
        pages.some(
          (p, i) =>
            p.page_number !== i + 1 ||
            ![p.width, p.height].every(
              (n) => Number.isInteger(n) && n > 0 && n <= 2400,
            ),
        )
      )
        throw new LearningError(400, 'Invalid page manifest.');
      if (
        !Array.isArray(chunks) ||
        chunks.length > 3000 ||
        chunks.some(
          (c, i) =>
            c.chunk_index !== i ||
            !Number.isInteger(c.page_number) ||
            c.page_number < 1 ||
            c.page_number > pages.length ||
            typeof c.content !== 'string' ||
            !c.content.trim() ||
            c.content.length > 10000,
        )
      )
        throw new LearningError(400, 'Invalid extracted text.');
      if (
        typeof input.checksum !== 'string' ||
        !/^[a-f0-9]{64}$/.test(input.checksum)
      )
        throw new LearningError(400, 'Invalid file checksum.');
      const { data: files, error: fe } = await db.storage
        .from('learning-previews')
        .list(prefix, { limit: 301 });
      if (
        fe ||
        !files ||
        pages.some(
          (p) =>
            !files.some(
              (f) =>
                f.name === `${String(p.page_number).padStart(4, '0')}.jpg` &&
                Number(f.metadata?.size) > 0 &&
                Number(f.metadata?.size) <= 2097152,
            ),
        )
      )
        throw new LearningError(
          409,
          'All page previews must be uploaded before completion.',
        );
      const warning = String(input.warnings || '').slice(0, 1000);
      // Worker warnings are restricted to a fixed vocabulary; no exception text is accepted.
      const warnings = warning
        .split(',')
        .filter((v) =>
          [
            'ocr_unavailable',
            'ocr_low_confidence',
            'no_extractable_text',
            'some_pages_without_text',
          ].includes(v),
        )
        .join(', ');
      const { error } = await db.rpc('complete_resource_job', {
        p_job: job.id,
        p_lease: job.lease_token,
        p_pages: pages.map((p) => ({ ...p, object_path: path(p.page_number) })),
        p_chunks: chunks,
        p_warnings: warnings,
        p_checksum: input.checksum,
      });
      if (error)
        throw new LearningError(
          409,
          'Document could not be activated. The lease or resource version may have changed.',
        );
      return json({ success: true });
    }
    throw new LearningError(404, 'Unknown worker operation.');
  } catch (error) {
    return failure(error);
  }
}
