import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from './server';

export const previewHeaders = {
  'Content-Type': 'image/jpeg',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Disposition': 'inline',
  Vary: 'Cookie',
  'Referrer-Policy': 'no-referrer',
};

export const immutablePreviewHeaders = {
  'Content-Type': 'image/jpeg',
  'Cache-Control': 'private, max-age=300, stale-while-revalidate=86400',
  'X-Content-Type-Options': 'nosniff',
  'Content-Disposition': 'inline',
  Vary: 'Cookie',
  'Referrer-Policy': 'no-referrer',
};

export async function streamPreview(
  db: SupabaseClient,
  bucket: string,
  path: string,
  signal: AbortSignal,
  immutable = false,
) {
  const { data, error } = await db.storage.from(bucket).download(path, {}, { signal }).asStream();
  if (error || !data) throw new LearningError(503, 'Preview could not be loaded.');
  return new Response(data, { headers: immutable ? immutablePreviewHeaders : previewHeaders });
}
