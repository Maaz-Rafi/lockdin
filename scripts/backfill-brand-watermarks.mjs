/**
 * Resumable, idempotent brand-only watermark backfill utility (Stage 1 Revised Policy).
 * Usage:
 *   node scripts/backfill-brand-watermarks.mjs --dry-run --limit=10
 */
import { createClient } from '@supabase/supabase-js';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import {
  BRAND_WATERMARK_VERSION,
  buildBrandWatermarkCachePath,
  resolveStampFormat,
  sha256Hex,
  WATERMARK_CACHE_BUCKET,
} from '../src/lib/learning/watermarks.mjs';

const execFileAsync = promisify(execFile);

const args = process.argv.slice(2);
const dryRun = !args.includes('--apply');
const limitArg = args.find((a) => a.startsWith('--limit='));
const limit = limitArg ? Math.max(1, Number(limitArg.split('=')[1]) || 10) : 10;

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
    process.exit(1);
  }

  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: resources, error } = await db
    .from('resources')
    .select('id, title, file_kind, active_version_id, resource_versions!resource_active_version(id, original_path, file_name, mime_type, checksum)')
    .eq('status', 'published')
    .neq('file_kind', 'link')
    .not('active_version_id', 'is', null)
    .limit(limit);

  if (error) {
    console.error('Failed to query resources:', error.message);
    process.exit(1);
  }

  console.log(`[backfill] mode=${dryRun ? 'DRY_RUN' : 'APPLY'} batch_size=${resources?.length ?? 0}`);

  const python = existsSync(resolve('.venv-worker/bin/python'))
    ? resolve('.venv-worker/bin/python')
    : resolve('.venv-worker/Scripts/python.exe');

  for (const r of resources ?? []) {
    const version = Array.isArray(r.resource_versions) ? r.resource_versions[0] : r.resource_versions;
    if (!version?.original_path) continue;
    const format = resolveStampFormat(version.mime_type, version.file_name, r.file_kind);
    if (!format) {
      console.log(`SKIP ${r.id} (${r.file_kind}) - non-stamped format`);
      continue;
    }

    const { data: cachedRow } = await db
      .from('brand_watermark_cache')
      .select('id')
      .eq('resource_id', r.id)
      .eq('version_id', version.id)
      .eq('watermark_version', BRAND_WATERMARK_VERSION)
      .maybeSingle();

    if (cachedRow) {
      console.log(`CACHED ${r.id} (${version.file_name})`);
      continue;
    }

    if (dryRun) {
      console.log(`WOULD_STAMP ${r.id} format=${format} file=${version.file_name}`);
      continue;
    }

    const { data: orig, error: dlErr } = await db.storage
      .from('learning-originals')
      .download(version.original_path);
    if (dlErr || !orig) {
      console.error(`FAIL_DOWNLOAD ${r.id}: ${dlErr?.message}`);
      continue;
    }

    const buf = Buffer.from(await orig.arrayBuffer());
    const checksum = sha256Hex(buf).slice(0, 20);
    const ext = version.file_name.split('.').pop()?.toLowerCase() || r.file_kind;
    const dir = await mkdtemp(join(tmpdir(), 'lockdin-backfill-'));
    try {
      const inFile = join(dir, `in.${ext}`);
      const outFile = join(dir, `out.${ext}`);
      await writeFile(inFile, buf);
      await execFileAsync(python, [
        resolve('worker/pdf_watermark.py'),
        '--format',
        format,
        '--input',
        inFile,
        '--output',
        outFile,
        '--logo',
        resolve('public/lockdin-logo.png'),
      ]);
      const stamped = await readFile(outFile);
      const cachePath = buildBrandWatermarkCachePath({
        sourceBucket: 'learning-originals',
        sourceId: r.id,
        versionOrChecksum: checksum,
        extension: ext,
      });
      await db.storage
        .from(WATERMARK_CACHE_BUCKET)
        .upload(cachePath, stamped, { contentType: version.mime_type, upsert: true });
      await db.from('brand_watermark_cache').upsert(
        {
          resource_id: r.id,
          version_id: version.id,
          source_checksum: checksum,
          file_format: format,
          watermark_version: BRAND_WATERMARK_VERSION,
          object_path: cachePath,
          file_size: stamped.length,
        },
        { onConflict: 'resource_id,version_id,source_checksum,file_format,watermark_version' },
      );
      console.log(`STAMPED ${r.id} (${stamped.length} bytes)`);
    } catch (err) {
      console.error(`FAIL_STAMP ${r.id} (${version.file_name}): ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

void main();
