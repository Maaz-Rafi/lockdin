#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';

const execFileAsync = promisify(execFile);

function parseArgs(argv) {
  const args = {
    apply: false,
    force: false,
    bucket: null,
    limit: 50,
  };
  for (const token of argv) {
    if (token === '--apply') args.apply = true;
    else if (token === '--dry-run') args.apply = false;
    else if (token === '--force') args.force = true;
    else if (token.startsWith('--bucket=')) args.bucket = token.slice('--bucket='.length).trim();
    else if (token.startsWith('--limit=')) {
      const n = Number.parseInt(token.slice('--limit='.length), 10);
      if (Number.isFinite(n) && n > 0) args.limit = Math.min(n, 5000);
    }
  }
  return args;
}

function resolvePythonBin() {
  const envPython = process.env.LOCKDIN_WATERMARK_PYTHON?.trim();
  if (envPython) return envPython;
  const winVenv = path.join(process.cwd(), '.venv-worker', 'Scripts', 'python.exe');
  if (existsSync(winVenv)) return winVenv;
  const nixVenv = path.join(process.cwd(), '.venv-worker', 'bin', 'python');
  if (existsSync(nixVenv)) return nixVenv;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

async function listPdfSources(db, bucketFilter, limit) {
  const candidates = [];

  if (!bucketFilter || bucketFilter === 'learning-originals') {
    const { data, error } = await db
      .from('resource_versions')
      .select('id, resource_id, original_path, file_name, mime_type, file_size, page_count, checksum, status')
      .eq('status', 'ready')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(`Failed to list resource_versions: ${error.message}`);
    for (const row of data ?? []) {
      const isPdf =
        row.mime_type === 'application/pdf' ||
        String(row.file_name || '').toLowerCase().endsWith('.pdf');
      if (!isPdf || !row.original_path) continue;
      candidates.push({
        sourceKey: `learning-originals:${row.id}`,
        bucket: 'learning-originals',
        objectPath: row.original_path,
        fileName: row.file_name,
        checksum: row.checksum || null,
        expectedPageCount: row.page_count || null,
        expectedSize: row.file_size || null,
      });
    }
  }

  if (!bucketFilter || bucketFilter === 'syllabus-documents') {
    const { data, error } = await db
      .from('syllabus_documents')
      .select('id, file_name, file_size, file_kind, verified_at')
      .eq('file_kind', 'pdf')
      .not('verified_at', 'is', null)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(`Failed to list syllabus_documents: ${error.message}`);
    for (const row of data ?? []) {
      candidates.push({
        sourceKey: `syllabus-documents:${row.id}`,
        bucket: 'syllabus-documents',
        objectPath: `${row.id}/syllabus.pdf`,
        fileName: row.file_name,
        checksum: null,
        expectedPageCount: null,
        expectedSize: row.file_size || null,
      });
    }
  }

  if (!bucketFilter || bucketFilter === 'rescue-private') {
    const { data, error } = await db
      .from('rescue_files')
      .select('id, name, mime, size, verified')
      .eq('verified', true)
      .eq('mime', 'application/pdf')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(`Failed to list rescue_files: ${error.message}`);
    for (const row of data ?? []) {
      candidates.push({
        sourceKey: `rescue-private:${row.id}`,
        bucket: 'rescue-private',
        objectPath: row.id,
        fileName: row.name,
        checksum: null,
        expectedPageCount: null,
        expectedSize: row.size || null,
      });
    }
  }

  return candidates.slice(0, limit);
}

async function verifyPdfWatermark(pythonBin, pdfBuffer) {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'lockdin-wm-backfill-'));
  const inPath = path.join(tmpDir, 'source.pdf');
  const outPath = path.join(tmpDir, 'verified.pdf');
  const scriptPath = path.join(process.cwd(), 'worker', 'pdf_watermark.py');
  try {
    await writeFile(inPath, pdfBuffer);
    await execFileAsync(
      pythonBin,
      [
        scriptPath,
        '--input',
        inPath,
        '--output',
        outPath,
        '--name',
        'LOCKD.IN Verification',
        '--email',
        'verify@tapmi-lockd.in',
        '--date',
        '15 Dec 2026',
      ],
      { timeout: 60000, maxBuffer: 2 * 1024 * 1024 },
    );
    const outStat = await stat(outPath);
    if (outStat.size < 100) {
      throw new Error('empty_watermarked_output');
    }
    return { ok: true, outputBytes: outStat.size };
  } finally {
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
    process.exitCode = 1;
    return;
  }

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const pythonBin = resolvePythonBin();
  const candidates = await listPdfSources(db, args.bucket, args.limit);
  const { data: existingRows } = await db
    .from('watermark_backfill_status')
    .select('source_key, checksum, status');
  const existingByKey = new Map((existingRows ?? []).map((row) => [row.source_key, row]));

  const summary = {
    mode: args.apply ? 'apply' : 'dry-run',
    scanned: candidates.length,
    skippedVerified: 0,
    verified: 0,
    failed: 0,
  };

  for (const item of candidates) {
    const prior = existingByKey.get(item.sourceKey);
    if (
      !args.force &&
      prior?.status === 'verified' &&
      (!item.checksum || prior.checksum === item.checksum)
    ) {
      summary.skippedVerified += 1;
      continue;
    }

    if (!args.apply) {
      console.log(`[dry-run] would verify ${item.sourceKey} (${item.bucket}/${item.objectPath})`);
      continue;
    }

    const { data: fileData, error: dlErr } = await db.storage
      .from(item.bucket)
      .download(item.objectPath);

    if (dlErr || !fileData) {
      summary.failed += 1;
      await db.from('watermark_backfill_status').upsert({
        source_key: item.sourceKey,
        bucket: item.bucket,
        object_path: item.objectPath,
        checksum: item.checksum || 'missing',
        page_count: item.expectedPageCount,
        file_size: item.expectedSize,
        status: 'failed',
        error_code: 'download_failed',
        updated_at: new Date().toISOString(),
      });
      continue;
    }

    const pdfBuffer = Buffer.from(await fileData.arrayBuffer());
    const checksum = item.checksum || sha256(pdfBuffer);

    try {
      await verifyPdfWatermark(pythonBin, pdfBuffer);
      summary.verified += 1;
      await db.from('watermark_backfill_status').upsert({
        source_key: item.sourceKey,
        bucket: item.bucket,
        object_path: item.objectPath,
        checksum,
        page_count: item.expectedPageCount,
        file_size: pdfBuffer.length,
        status: 'verified',
        error_code: null,
        verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    } catch (err) {
      summary.failed += 1;
      await db.from('watermark_backfill_status').upsert({
        source_key: item.sourceKey,
        bucket: item.bucket,
        object_path: item.objectPath,
        checksum,
        page_count: item.expectedPageCount,
        file_size: pdfBuffer.length,
        status: 'failed',
        error_code: err instanceof Error ? err.message.slice(0, 80) : 'watermark_failed',
        updated_at: new Date().toISOString(),
      });
    }
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
