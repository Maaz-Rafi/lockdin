import 'server-only';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from './server';
import { logActivity } from './activity-log';
import {
  BRAND_WATERMARK_VERSION,
  buildBrandWatermarkCachePath,
  isPdfPayload,
  MAX_WATERMARK_PDF_BYTES,
  resolveStampFormat,
  sha256Hex,
  WATERMARK_CACHE_BUCKET,
} from './watermarks.mjs';
import type { Profile } from '@/types';

const execFileAsync = promisify(execFile);

function workerPythonBinary(): string | null {
  const configured = process.env.LOCKDIN_WATERMARK_PYTHON?.trim();
  if (configured && existsSync(configured)) return configured;
  const winVenv = resolve('.venv-worker/Scripts/python.exe');
  if (existsSync(winVenv)) return winVenv;
  const unixVenv = resolve('.venv-worker/bin/python');
  if (existsSync(unixVenv)) return unixVenv;
  return null;
}

export async function stampFileWithWorker(
  sourceBytes: Buffer,
  {
    format,
    extension,
  }: {
    format: 'pdf' | 'pptx' | 'docx' | 'xlsx' | 'image';
    extension: string;
  },
): Promise<Buffer> {
  if (format === 'pdf' && !isPdfPayload('application/pdf', 'doc.pdf', sourceBytes)) {
    throw new LearningError(422, 'The file is not a valid PDF document.', 'WATERMARK_INVALID_PDF');
  }
  if (sourceBytes.length > MAX_WATERMARK_PDF_BYTES) {
    throw new LearningError(413, 'This file exceeds the 50 MB download processing limit.', 'WATERMARK_TOO_LARGE');
  }

  const python = workerPythonBinary();
  const script = resolve('worker/pdf_watermark.py');
  const logo = resolve('public/lockdin-logo.png');
  if (!python || !existsSync(script)) {
    throw new LearningError(
      503,
      'Download branding is temporarily unavailable. Please try again shortly.',
      'WATERMARK_UNAVAILABLE',
    );
  }

  const dir = await mkdtemp(join(tmpdir(), 'lockdin-wm-'));
  const inFile = join(dir, `source.${extension}`);
  const outFile = join(dir, `stamped.${extension}`);
  try {
    await writeFile(inFile, sourceBytes);
    await execFileAsync(
      python,
      [
        script,
        '--format',
        format,
        '--input',
        inFile,
        '--output',
        outFile,
        '--logo',
        logo,
      ],
      { timeout: 60_000, maxBuffer: 1024 * 1024, windowsHide: true },
    );
    const stamped = await readFile(outFile);
    if (!stamped.length || (format === 'pdf' && !isPdfPayload('application/pdf', 'out.pdf', stamped))) {
      throw new LearningError(503, 'Stamped output failed verification. Please try again.', 'WATERMARK_FAILED');
    }
    return stamped;
  } catch (err) {
    if (err instanceof LearningError) throw err;
    throw new LearningError(
      503,
      'File download branding could not complete right now. Please try again.',
      'WATERMARK_FAILED',
    );
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export function safeDownloadHeaders(fileName: string, contentType: string, byteLength?: number): Headers {
  const safeName = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase(),
  );
  const headers = new Headers({
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encoded}`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'",
  });
  if (typeof byteLength === 'number') {
    headers.set('Content-Length', String(byteLength));
  }
  return headers;
}

/**
 * Serves a permitted student file download with fail-closed LOCKD.IN brand-only stamping
 * (NO personal student name/email on the file), shared checksum cache, and `activity_log` telemetry.
 */
export async function serveWatermarkedDownload({
  db,
  profile,
  sourceBucket,
  sourcePath,
  sourceId,
  versionOrChecksum,
  downloadName,
  mimeType,
  fileKind,
  signal,
  metadata = {},
}: {
  db: SupabaseClient;
  profile: Profile;
  sourceBucket: string;
  sourcePath: string;
  sourceId: string;
  versionOrChecksum?: string | null;
  downloadName: string;
  mimeType?: string | null;
  fileKind?: string | null;
  signal: AbortSignal;
  metadata?: Record<string, unknown>;
}): Promise<Response> {
  const format = resolveStampFormat(mimeType, downloadName, fileKind);
  const ext = (downloadName.split('.').pop() || fileKind || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const resolvedMime = mimeType || (format === 'pdf' ? 'application/pdf' : 'application/octet-stream');

  if (!format) {
    // Non-stampable formats pass through the authorized private pipeline unchanged
    const original = await db.storage.from(sourceBucket).download(sourcePath, {}, { signal });
    if (original.error || !original.data) {
      throw new LearningError(503, 'The document is temporarily unavailable.', 'DOWNLOAD_SOURCE_UNAVAILABLE');
    }
    const buf = Buffer.from(await original.data.arrayBuffer());
    await logActivity(db, {
      userId: profile.id,
      feature: 'notes_download',
      action: 'download:file',
      status: 'completed',
      summary: `Downloaded ${downloadName}`.slice(0, 120),
      metadata: { resourceId: sourceId, resourceTitle: downloadName, fileKind: ext, ...metadata },
    });
    return new Response(new Uint8Array(buf), {
      headers: safeDownloadHeaders(downloadName, resolvedMime, buf.length),
    });
  }

  const versionKey = versionOrChecksum ? `${versionOrChecksum}` : '';
  if (versionKey) {
    const cachePath = buildBrandWatermarkCachePath({
      sourceBucket,
      sourceId,
      versionOrChecksum: versionKey,
      extension: ext,
      watermarkVersion: BRAND_WATERMARK_VERSION,
    });
    const cached = await db.storage.from(WATERMARK_CACHE_BUCKET).download(cachePath, {}, { signal }).catch(() => null);
    if (cached && !cached.error && cached.data) {
      const buf = Buffer.from(await cached.data.arrayBuffer());
      if (buf.length && (format !== 'pdf' || isPdfPayload('application/pdf', downloadName, buf))) {
        await logActivity(db, {
          userId: profile.id,
          feature: 'notes_download',
          action: `download:${format}`,
          status: 'completed',
          summary: `Downloaded ${downloadName}`.slice(0, 120),
          metadata: { resourceId: sourceId, resourceTitle: downloadName, fileKind: format, ...metadata },
        });
        return new Response(new Uint8Array(buf), {
          headers: safeDownloadHeaders(downloadName, resolvedMime, buf.length),
        });
      }
    }
  }

  const original = await db.storage.from(sourceBucket).download(sourcePath, {}, { signal });
  if (original.error || !original.data) {
    throw new LearningError(503, 'The document is temporarily unavailable.', 'DOWNLOAD_SOURCE_UNAVAILABLE');
  }
  const sourceBuf = Buffer.from(await original.data.arrayBuffer());
  const checksum = sha256Hex(sourceBuf).slice(0, 20);
  const exactCachePath = buildBrandWatermarkCachePath({
    sourceBucket,
    sourceId,
    versionOrChecksum: checksum,
    extension: ext,
    watermarkVersion: BRAND_WATERMARK_VERSION,
  });

  const stamped = await stampFileWithWorker(sourceBuf, { format, extension: ext });

  await db.storage
    .from(WATERMARK_CACHE_BUCKET)
    .upload(exactCachePath, stamped, { contentType: resolvedMime, upsert: true })
    .catch(() => {});

  if (/^[0-9a-f-]{36}$/i.test(versionKey)) {
    try {
      await db
        .from('brand_watermark_cache')
        .upsert(
          {
            resource_id: sourceId,
            version_id: versionKey,
            source_checksum: checksum,
            file_format: format,
            watermark_version: BRAND_WATERMARK_VERSION,
            object_path: exactCachePath,
            file_size: stamped.length,
          },
          { onConflict: 'resource_id,version_id,source_checksum,file_format,watermark_version' },
        );
    } catch {
      // Cache index write is best-effort
    }
  }

  await logActivity(db, {
    userId: profile.id,
    feature: 'notes_download',
    action: `download:${format}`,
    status: 'completed',
    summary: `Downloaded ${downloadName}`.slice(0, 120),
    metadata: { resourceId: sourceId, resourceTitle: downloadName, fileKind: format, ...metadata },
  });

  return new Response(new Uint8Array(stamped), {
    headers: safeDownloadHeaders(downloadName, resolvedMime, stamped.length),
  });
}

export async function serveWatermarkedPdf(args: {
  db: SupabaseClient;
  profile: Profile;
  sourceBucket: string;
  sourcePath: string;
  sourceId: string;
  versionOrChecksum?: string | null;
  downloadName: string;
  signal: AbortSignal;
  metadata?: Record<string, unknown>;
}): Promise<Response> {
  const cleanName = args.downloadName.toLowerCase().endsWith('.pdf')
    ? args.downloadName
    : `${args.downloadName}.pdf`;
  return serveWatermarkedDownload({
    ...args,
    downloadName: cleanName,
    mimeType: 'application/pdf',
    fileKind: 'pdf',
  });
}
