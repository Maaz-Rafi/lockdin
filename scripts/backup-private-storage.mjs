import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const PRODUCTION_URL = 'https://cbspfkhtjigovxjhfrst.supabase.co';
const PRIVATE_BUCKETS = [
  'learning-originals',
  'learning-previews',
  'study-private-originals',
  'study-private-previews',
];

async function listBucketObjects(storage, bucket, prefix = '') {
  const objects = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const { data, error } = await storage.from(bucket).list(prefix, { limit, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`Failed to list ${bucket}/${prefix}: ${error.message}`);
    if (!data || data.length === 0) break;
    for (const entry of data) {
      const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) {
        objects.push(...await listBucketObjects(storage, bucket, fullPath));
      } else {
        objects.push({ path: fullPath, size: entry.metadata?.size ?? null, updatedAt: entry.updated_at ?? null });
      }
    }
    if (data.length < limit) break;
    offset += limit;
  }
  return objects;
}

async function verifyManifest(dir) {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
  let verified = 0;
  for (const item of manifest.objects) {
    const data = await readFile(join(dir, item.bucket, item.path));
    const sha256 = createHash('sha256').update(data).digest('hex');
    if (data.byteLength !== item.bytes || sha256 !== item.sha256) {
      throw new Error(`Integrity mismatch for ${item.bucket}/${item.path}`);
    }
    verified += 1;
  }
  if (verified !== manifest.totalObjects) {
    throw new Error(`Object count mismatch: expected ${manifest.totalObjects}, verified ${verified}`);
  }
  console.log(JSON.stringify({ status: 'VERIFIED', totalObjects: verified, totalBytes: manifest.totalBytes }));
}

async function runBackup() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url !== PRODUCTION_URL || !key) {
    throw new Error('Set NEXT_PUBLIC_SUPABASE_URL to Production (cbspfkhtjigovxjhfrst) and SUPABASE_SERVICE_ROLE_KEY in environment.');
  }

  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const baseDir = process.env.LOCKDIN_BACKUP_DIR
    ? resolve(process.env.LOCKDIN_BACKUP_DIR)
    : join(process.env.LOCALAPPDATA || resolve('..'), 'LOCKD.IN Private Backups', `storage-${stamp}`);
  await mkdir(baseDir, { recursive: true });

  const manifest = { createdAt: new Date().toISOString(), projectRef: 'cbspfkhtjigovxjhfrst', buckets: {}, totalObjects: 0, totalBytes: 0, objects: [] };
  const checksumLines = [];

  for (const bucket of PRIVATE_BUCKETS) {
    const { data: meta, error: metaErr } = await db.storage.getBucket(bucket);
    if (metaErr || !meta) throw new Error(`Bucket ${bucket} unavailable: ${metaErr?.message}`);
    if (meta.public !== false) throw new Error(`Refusing backup: bucket ${bucket} is public.`);

    const entries = await listBucketObjects(db.storage, bucket);
    manifest.buckets[bucket] = { public: meta.public, count: entries.length, bytes: 0 };

    for (const entry of entries) {
      if (entry.path.split('/').includes('..')) throw new Error(`Unsafe object path in ${bucket}`);
      const { data: blob, error: dlErr } = await db.storage.from(bucket).download(entry.path);
      if (dlErr || !blob) throw new Error(`Download failed for ${bucket}/${entry.path}: ${dlErr?.message}`);
      const buffer = Buffer.from(await blob.arrayBuffer());
      const sha256 = createHash('sha256').update(buffer).digest('hex');
      const target = join(baseDir, bucket, entry.path);
      await mkdir(dirname(target), { recursive: true });
      await new Promise((res, rej) => {
        const ws = createWriteStream(target);
        ws.on('finish', res);
        ws.on('error', rej);
        ws.end(buffer);
      });
      manifest.buckets[bucket].bytes += buffer.byteLength;
      manifest.totalObjects += 1;
      manifest.totalBytes += buffer.byteLength;
      manifest.objects.push({ bucket, path: entry.path, bytes: buffer.byteLength, sha256 });
      checksumLines.push(`${sha256}  ${bucket}/${entry.path}`);
    }
  }

  await writeFile(join(baseDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  await writeFile(join(baseDir, 'SHA256SUMS.txt'), checksumLines.join('\n') + '\n');
  console.log(JSON.stringify({ status: 'COMPLETE', buckets: manifest.buckets, totalObjects: manifest.totalObjects, totalBytes: manifest.totalBytes }));
}

const verifyIdx = process.argv.indexOf('--verify');
if (verifyIdx !== -1 && process.argv[verifyIdx + 1]) {
  await verifyManifest(resolve(process.argv[verifyIdx + 1]));
} else {
  await runBackup();
}
