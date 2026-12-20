import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { runHybridGuideJson } from './hybrid-ai';

export interface ExtractedDraftTopic {
  name: string;
  description: string;
  importance: number;
  confidence: number;
}

export async function extractChapterTopicsAsDrafts(params: {
  db: SupabaseClient;
  actor: string;
  chapterId: string;
  jobId?: string | null;
  signal?: AbortSignal;
}): Promise<{
  chapterId: string;
  subjectId: string;
  createdCount: number;
  status: 'completed' | 'no_materials';
  topics: Array<{ id: string; name: string; status: string }>;
}> {
  const { db, actor, chapterId, jobId = null, signal } = params;

  // 1. Load chapter strictly and verify parent subject
  const { data: unit, error: unitErr } = await db
    .from('units')
    .select('id, subject_id, name, unit_number')
    .eq('id', chapterId)
    .maybeSingle();

  if (unitErr || !unit) {
    throw new Error('Chapter not found.');
  }

  // 2. Load ONLY resources belonging to THIS chapter
  const { data: resources } = await db
    .from('resources')
    .select('id, title, active_version_id')
    .eq('unit_id', chapterId)
    .eq('subject_id', unit.subject_id)
    .eq('status', 'published')
    .limit(12);

  const validResources = (resources ?? []).filter((r) => Boolean(r.active_version_id));
  if (validResources.length === 0) {
    return {
      chapterId,
      subjectId: String(unit.subject_id),
      createdCount: 0,
      status: 'no_materials',
      topics: [],
    };
  }

  const { data: chunks } = await db
    .from('document_chunks')
    .select('resource_id, page_number, content')
    .in(
      'resource_id',
      validResources.map((r) => String(r.id)),
    )
    .order('page_number', { ascending: true })
    .limit(60);

  const excerptText = (chunks ?? [])
    .map((c) => `[p.${Number(c.page_number ?? 1)}] ${String(c.content ?? '').slice(0, 450)}`)
    .join('\n')
    .slice(0, 24000);

  if (!excerptText.trim()) {
    return {
      chapterId,
      subjectId: String(unit.subject_id),
      createdCount: 0,
      status: 'no_materials',
      topics: [],
    };
  }

  const sourceHash = createHash('sha256').update(excerptText).digest('hex').slice(0, 32);

  const prompt = [
    `You are an academic curriculum architect extracting ordered topics strictly from the chapter "${String(unit.name)}".`,
    `Return ONLY valid JSON: { "topics": [{ "name": "...", "description": "...", "importance": 1-5, "confidence": 0.0-1.0 }] }.`,
    `Rules:`,
    `- Extract 4 to 10 ordered topics strictly supported by the provided chapter excerpts.`,
    `- Do NOT invent topics from other chapters or subjects.`,
    `- Preserve the teaching sequence found in the material.`,
    `\nChapter Excerpts:\n${excerptText}`,
  ].join('\n');

  const res = await runHybridGuideJson<{ topics?: ExtractedDraftTopic[] }>({
    db,
    studentId: actor,
    feature: 'guide_mode',
    task: 'source-guide',
    preferredTier: 'frontier',
    instructions: 'Return strict JSON containing ordered topics grounded strictly in the provided chapter excerpts.',
    input: prompt,
    maxOutputTokens: 3000,
    timeoutMs: 45000,
    signal,
  });

  const extracted = Array.isArray(res?.data?.topics) ? res!.data!.topics! : [];
  if (extracted.length === 0) {
    return {
      chapterId,
      subjectId: String(unit.subject_id),
      createdCount: 0,
      status: 'no_materials',
      topics: [],
    };
  }

  const createdTopics: Array<{ id: string; name: string; status: string }> = [];
  const primaryResourceId = String(validResources[0].id);

  for (let i = 0; i < extracted.length; i++) {
    const item = extracted[i];
    const cleanName = String(item.name ?? '').trim().slice(0, 140);
    if (!cleanName) continue;

    // Insert as DRAFT only — never auto-publish AI-extracted topics
    const { data: inserted, error: insertErr } = await db
      .from('topics')
      .insert({
        unit_id: chapterId,
        subject_id: unit.subject_id,
        name: cleanName,
        description: String(item.description ?? '').trim().slice(0, 500),
        level: 'topic',
        importance: Math.min(5, Math.max(1, Math.round(Number(item.importance ?? 3)))),
        sort_order: (i + 1) * 10,
        status: 'draft',
        source_hash: sourceHash,
        source_resource_id: primaryResourceId,
        extraction_version: 1,
        confidence_score: Math.min(1, Math.max(0, Number(item.confidence ?? 0.8))),
        generation_job_id: jobId,
      })
      .select('id, name, status')
      .maybeSingle();

    if (!insertErr && inserted) {
      createdTopics.push({
        id: String(inserted.id),
        name: String(inserted.name),
        status: String(inserted.status),
      });
    }
  }

  return {
    chapterId,
    subjectId: String(unit.subject_id),
    createdCount: createdTopics.length,
    status: 'completed',
    topics: createdTopics,
  };
}
