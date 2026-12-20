import type { SupabaseClient } from '@supabase/supabase-js';

export interface ChapterRetrievalHealth {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  chapterId: string;
  chapterNumber: number;
  chapterName: string;
  resourceCount: number;
  chunkCount: number;
  missingChapterChunks: number;
  status: 'healthy' | 'needs_backfill' | 'no_chunks' | 'no_resources';
  remediation: string;
}

export async function computeChapterRetrievalHealth(
  db: SupabaseClient,
): Promise<{
  chapters: ChapterRetrievalHealth[];
  summary: {
    totalChapters: number;
    healthyChapters: number;
    needsBackfillChapters: number;
    missingChunkChapters: number;
    missingResourceChapters: number;
    totalChunksAudited: number;
    totalMissingChapterChunks: number;
  };
}> {
  const [subjectsRes, unitsRes, resourcesRes] = await Promise.all([
    db.from('subjects').select('id, code, name, status').eq('status', 'published').order('code'),
    db.from('units').select('id, subject_id, name, unit_number, status').eq('status', 'published').order('unit_number'),
    db.from('resources').select('id, subject_id, unit_id, active_version_id, status').eq('status', 'published'),
  ]);

  const subjects = (subjectsRes.data ?? []) as Array<{ id: string; code: string; name: string }>;
  const units = (unitsRes.data ?? []) as Array<{ id: string; subject_id: string; name: string; unit_number: number }>;
  const resources = (resourcesRes.data ?? []) as Array<{ id: string; subject_id: string; unit_id: string | null; active_version_id: string | null }>;

  const subjectById = new Map(subjects.map((s) => [String(s.id), s]));
  const resourcesByUnit = new Map<string, string[]>();
  for (const r of resources) {
    if (!r.unit_id) continue;
    const list = resourcesByUnit.get(String(r.unit_id)) ?? [];
    list.push(String(r.id));
    resourcesByUnit.set(String(r.unit_id), list);
  }

  // Count chunks per resource safely without heavy vector scan
  const allResourceIds = resources.filter((r) => Boolean(r.unit_id)).map((r) => String(r.id));
  const chunkCountByResource = new Map<string, number>();
  const missingByResource = new Map<string, number>();

  if (allResourceIds.length > 0) {
    const { data: chunks } = await db
      .from('document_chunks')
      .select('resource_id, chapter_id')
      .in('resource_id', allResourceIds.slice(0, 200))
      .limit(5000);

    for (const c of chunks ?? []) {
      const rid = String(c.resource_id);
      chunkCountByResource.set(rid, (chunkCountByResource.get(rid) ?? 0) + 1);
      if (!c.chapter_id) {
        missingByResource.set(rid, (missingByResource.get(rid) ?? 0) + 1);
      }
    }
  }

  const chapters: ChapterRetrievalHealth[] = [];
  let totalChunksAudited = 0;
  let totalMissingChapterChunks = 0;

  for (const u of units) {
    const subj = subjectById.get(String(u.subject_id));
    if (!subj) continue;
    const unitResources = resourcesByUnit.get(String(u.id)) ?? [];
    const chunkCount = unitResources.reduce((acc, rid) => acc + (chunkCountByResource.get(rid) ?? 0), 0);
    const missingChapterChunks = unitResources.reduce((acc, rid) => acc + (missingByResource.get(rid) ?? 0), 0);
    totalChunksAudited += chunkCount;
    totalMissingChapterChunks += missingChapterChunks;

    let status: ChapterRetrievalHealth['status'] = 'healthy';
    let remediation = 'Ready for chapter-scoped retrieval.';
    if (unitResources.length === 0) {
      status = 'no_resources';
      remediation = 'Upload and publish chapter-specific slides or notes.';
    } else if (chunkCount === 0) {
      status = 'no_chunks';
      remediation = 'Reprocess resources so text chunks are extracted.';
    } else if (missingChapterChunks > 0) {
      status = 'needs_backfill';
      remediation = 'Run migration 20261225000001_pass1_chunk_backfill_and_health.sql to backfill chapter_id.';
    }

    chapters.push({
      subjectId: String(subj.id),
      subjectCode: String(subj.code || ''),
      subjectName: String(subj.name || ''),
      chapterId: String(u.id),
      chapterNumber: Number(u.unit_number ?? 0),
      chapterName: String(u.name || ''),
      resourceCount: unitResources.length,
      chunkCount,
      missingChapterChunks,
      status,
      remediation,
    });
  }

  return {
    chapters,
    summary: {
      totalChapters: chapters.length,
      healthyChapters: chapters.filter((c) => c.status === 'healthy').length,
      needsBackfillChapters: chapters.filter((c) => c.status === 'needs_backfill').length,
      missingChunkChapters: chapters.filter((c) => c.status === 'no_chunks').length,
      missingResourceChapters: chapters.filter((c) => c.status === 'no_resources').length,
      totalChunksAudited,
      totalMissingChapterChunks,
    },
  };
}
