import 'server-only';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { LearningError } from './server';
import { logActivity } from './activity-log';
import {
  buildPreviewWatermarkSvg,
  buildWatermarkCachePath,
  formatIstAccessDate,
  isPdfPayload,
  MAX_WATERMARK_PDF_BYTES,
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

function watermarkSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'lockdin-dev-watermark-key'
  );
}

export function studentDisplayForWatermark(profile: Pick<Profile, 'full_name' | 'nickname' | 'email'>): string {
  return (
    profile.full_name?.trim() ||
    profile.nickname?.trim() ||
    profile.email.split('@')[0] ||
    'Student'
  );
}

/**
 * Composites a repeating diagonal student watermark (~10.5% opacity) onto a preview JPEG buffer.
 */
export async function applyPreviewWatermarkToImageBuffer(
  imageBuffer: Buffer,
  options: { studentName: string; accessDateIst?: string },
): Promise<Buffer> {
  const pipeline = sharp(imageBuffer);
  const meta = await pipeline.metadata();
  const width = meta.width || 1600;
  const height = meta.height || 2000;
  const svg = Buffer.from(
    buildPreviewWatermarkSvg({
      width,
      height,
      studentName: options.studentName,
      accessDateIst: options.accessDateIst ?? formatIstAccessDate(),
    }),
  );
  return pipeline
    .composite([{ input: svg }])
    .jpeg({ quality: 82, progressive: true })
    .toBuffer();
}

export async function watermarkPdfBufferWithWorker(
  sourceBytes: Buffer,
  {
    studentName,
    studentEmail,
    accessDateIst,
  }: { studentName: string; studentEmail: string; accessDateIst: string },
): Promise<Buffer> {
  if (!isPdfPayload('application/pdf', 'doc.pdf', sourceBytes)) {
    throw new LearningError(422, 'The file is not a valid PDF document.', 'WATERMARK_INVALID_PDF');
  }
  if (sourceBytes.length > MAX_WATERMARK_PDF_BYTES) {
    throw new LearningError(413, 'This PDF exceeds the 50 MB download processing limit.', 'WATERMARK_TOO_LARGE');
  }

  const python = workerPythonBinary();
  const script = resolve('worker/pdf_watermark.py');
  if (!python || !existsSync(script)) {
    throw new LearningError(
      503,
      'Personalized PDF watermarking is temporarily unavailable. Please try again shortly.',
      'WATERMARK_UNAVAILABLE',
    );
  }

  const dir = await mkdtemp(join(tmpdir(), 'lockdin-wm-'));
  const inFile = join(dir, 'source.pdf');
  const outFile = join(dir, 'watermarked.pdf');
  try {
    await writeFile(inFile, sourceBytes);
    await execFileAsync(
      python,
      [
        script,
        '--input',
        inFile,
        '--output',
        outFile,
        '--name',
        studentName,
        '--email',
        studentEmail,
        '--date',
        accessDateIst,
      ],
      { timeout: 60_000, maxBuffer: 1024 * 1024, windowsHide: true },
    );
    const stamped = await readFile(outFile);
    if (!stamped.length || !isPdfPayload('application/pdf', 'out.pdf', stamped)) {
      throw new LearningError(503, 'Watermarked PDF output failed verification. Please try again.', 'WATERMARK_FAILED');
    }
    return stamped;
  } catch (err) {
    if (err instanceof LearningError) throw err;
    throw new LearningError(
      503,
      'Personalized PDF watermarking could not complete right now. Please try again.',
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
 * Serves a permitted student PDF download with mandatory fail-closed server watermarking,
 * student+date+version isolated cache in private bucket `learning-watermarked`,
 * and `activity_log` (`notes_download`) telemetry. Never returns clean original PDFs.
 */
export async function serveWatermarkedPdf({
  db,
  profile,
  sourceBucket,
  sourcePath,
  sourceId,
  versionOrChecksum,
  downloadName,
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
  signal: AbortSignal;
  metadata?: Record<string, unknown>;
}): Promise<Response> {
  const accessDateIst = formatIstAccessDate();
  const studentName = studentDisplayForWatermark(profile);
  const cleanName = downloadName.toLowerCase().endsWith('.pdf') ? downloadName : `${downloadName}.pdf`;

  const tryServe = async (versionKey: string, preloadedSource?: Buffer) => {
    const cachePath = buildWatermarkCachePath({
      sourceBucket,
      sourceId,
      versionOrChecksum: versionKey,
      studentId: profile.id,
      secret: watermarkSecret(),
    });

    const cached = await db.storage.from(WATERMARK_CACHE_BUCKET).download(cachePath, {}, { signal }).catch(() => null);
    if (cached && !cached.error && cached.data) {
      const buf = Buffer.from(await cached.data.arrayBuffer());
      if (isPdfPayload('application/pdf', cleanName, buf)) {
        await logActivity(db, {
          userId: profile.id,
          feature: 'notes_download',
          action: 'download:pdf',
          status: 'completed',
          summary: `Downloaded ${cleanName}`,
          metadata: {
            resourceId: sourceId,
            resourceTitle: cleanName,
            fileKind: 'pdf',
            ...metadata,
          },
        });
        return new Response(new Uint8Array(buf), {
          headers: safeDownloadHeaders(cleanName, 'application/pdf', buf.length),
        });
      }
    }

    let sourceBuf = preloadedSource;
    if (!sourceBuf) {
      const original = await db.storage.from(sourceBucket).download(sourcePath, {}, { signal });
      if (original.error || !original.data) {
        throw new LearningError(503, 'The document is temporarily unavailable.', 'DOWNLOAD_SOURCE_UNAVAILABLE');
      }
      sourceBuf = Buffer.from(await original.data.arrayBuffer());
      const derivedChecksum = sha256Hex(sourceBuf).slice(0, 16);
      if (derivedChecksum !== versionKey) {
        // Re-key by actual source checksum if no strong checksum was supplied
        const exactCachePath = buildWatermarkCachePath({
          sourceBucket,
          sourceId,
          versionOrChecksum: `${versionKey}-${derivedChecksum}`,
          studentId: profile.id,
          secret: watermarkSecret(),
        });
        const secondHit = await db.storage.from(WATERMARK_CACHE_BUCKET).download(exactCachePath, {}, { signal }).catch(() => null);
        if (secondHit && !secondHit.error && secondHit.data) {
          const hitBuf = Buffer.from(await secondHit.data.arrayBuffer());
          if (isPdfPayload('application/pdf', cleanName, hitBuf)) {
            await logActivity(db, {
              userId: profile.id,
              feature: 'notes_download',
              action: 'download:pdf',
              status: 'completed',
              summary: `Downloaded ${cleanName}`,
              metadata: { resourceId: sourceId, resourceTitle: cleanName, fileKind: 'pdf', ...metadata },
            });
            return new Response(new Uint8Array(hitBuf), {
              headers: safeDownloadHeaders(cleanName, 'application/pdf', hitBuf.length),
            });
          }
        }
        const stamped = await watermarkPdfBufferWithWorker(sourceBuf, {
          studentName,
          studentEmail: profile.email,
          accessDateIst,
        });
        await db.storage
          .from(WATERMARK_CACHE_BUCKET)
          .upload(exactCachePath, stamped, { contentType: 'application/pdf', upsert: true })
          .catch(() => {});
        await logActivity(db, {
          userId: profile.id,
          feature: 'notes_download',
          action: 'download:pdf',
          status: 'completed',
          summary: `Downloaded ${cleanName}`,
          metadata: { resourceId: sourceId, resourceTitle: cleanName, fileKind: 'pdf', ...metadata },
        });
        return new Response(new Uint8Array(stamped), {
          headers: safeDownloadHeaders(cleanName, 'application/pdf', stamped.length),
        });
      }
    }

    const stamped = await watermarkPdfBufferWithWorker(sourceBuf, {
      studentName,
      studentEmail: profile.email,
      accessDateIst,
    });
    await db.storage
      .from(WATERMARK_CACHE_BUCKET)
      .upload(cachePath, stamped, { contentType: 'application/pdf', upsert: true })
      .catch(() => {});
    await logActivity(db, {
      userId: profile.id,
      feature: 'notes_download',
      action: 'download:pdf',
      status: 'completed',
      summary: `Downloaded ${cleanName}`,
      metadata: { resourceId: sourceId, resourceTitle: cleanName, fileKind: 'pdf', ...metadata },
    });
    return new Response(new Uint8Array(stamped), {
      headers: safeDownloadHeaders(cleanName, 'application/pdf', stamped.length),
    });
  };

  try {
    return await tryServe(versionOrChecksum || 'v1');
  } catch (err) {
    const code = err instanceof LearningError ? err.code : 'WATERMARK_FAILED';
    await logActivity(db, {
      userId: profile.id,
      feature: 'notes_download',
      action: 'download:pdf',
      status: 'failed',
      summary: `Download failed for ${cleanName}`,
      metadata: { resourceId: sourceId, resourceTitle: cleanName, fileKind: 'pdf', errorCode: code, ...metadata },
    });
    throw err;
  }
}
