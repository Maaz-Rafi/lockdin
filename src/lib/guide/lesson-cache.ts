import 'server-only';
import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Changes whenever the notes, the voice or the request changes, so stale lessons are never served. */
export function lessonCacheKey(parts: Array<string | null | undefined>) {
  return createHash('sha256').update(JSON.stringify(parts.map((p) => p ?? ''))).digest('hex');
}

export async function readLessonCache(db: SupabaseClient, key: string): Promise<string | null> {
  try {
    const { data, error } = await db.from('guide_lesson_cache').select('content').eq('cache_key', key).maybeSingle();
    return !error && data?.content ? String(data.content) : null;
  } catch {
    return null;
  }
}

/** Best effort: without the table, lessons are simply generated each time. Never store anything about a student. */
export async function writeLessonCache(
  db: SupabaseClient,
  key: string,
  row: { subjectId?: string | null; topicId?: string | null; kind: string; content: string },
) {
  try {
    await db.from('guide_lesson_cache').upsert(
      {
        cache_key: key,
        subject_id: row.subjectId && UUID_RE.test(row.subjectId) ? row.subjectId : null,
        topic_id: row.topicId && UUID_RE.test(row.topicId) ? row.topicId : null,
        kind: row.kind,
        content: row.content.slice(0, 60000),
      },
      { onConflict: 'cache_key' },
    );
  } catch {
    // Optional
  }
}
