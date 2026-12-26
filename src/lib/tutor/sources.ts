import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { syllabusText } from '@/lib/learning/syllabus-document-formats.mjs';
import { explanationPages, tagSources, type NoteSource } from './generate-helpers.mjs';

const LETTER: Record<string, 'P' | 'L' | 'S'> = {
  professor: 'P', teacher: 'P', premium_lockdin: 'L', premium: 'L', short_written: 'S', student: 'S',
};
const unreadable = () => new LearningError(503, 'The chapter files could not be read. Please try again.');

/**
 * Everything a chapter can be taught from: the published files with readable text (professor's PPT, premium
 * notes, short notes) and the Explain-the-PPT text Admin already generated for those files.
 */
export async function chapterSources(db: SupabaseClient, unitId: string): Promise<NoteSource[]> {
  const { data: files, error } = await db
    .from('resources')
    .select('id, title, category, active_version_id, updated_at')
    .eq('unit_id', unitId)
    .eq('status', 'published')
    .not('active_version_id', 'is', null)
    .order('updated_at', { ascending: false });
  if (error) throw unreadable();
  const wanted = (files ?? []).filter((file) => LETTER[file.category]);
  if (!wanted.length) return [];

  const chunks: Array<{ version_id: string; page_number: number; content: string }> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error: chunkError } = await db
      .from('document_chunks')
      .select('id, version_id, page_number, chunk_index, content')
      .in('version_id', wanted.map((file) => file.active_version_id))
      .order('version_id').order('chunk_index').order('id')
      .range(from, from + 999);
    if (chunkError) throw unreadable();
    chunks.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  const own: NoteSource[] = tagSources(wanted
    .map((file) => ({
      letter: LETTER[file.category],
      title: file.title as string,
      category: file.category as string,
      version: file.active_version_id as string,
      pages: chunks
        .filter((chunk) => chunk.version_id === file.active_version_id)
        .map((chunk) => ({ page: Number(chunk.page_number), text: String(chunk.content) })),
    }))
    .filter((source) => source.pages.length));

  // Only explanations Admin made for everybody. A student's own explanation never ends up in a shared lesson.
  const { data: explained, error: explainError } = await db
    .from('guide_document_explanations')
    .select('resource_id, resource_version_id, overview, sections_json, status, updated_at')
    .in('resource_id', wanted.map((file) => file.id))
    .eq('is_shared', true)
    .in('status', ['approved', 'draft'])
    .order('updated_at', { ascending: false });
  if (explainError) console.warn('AI Tutor: explanations not read', { code: explainError.code });
  const extra: NoteSource[] = [];
  for (const file of wanted) {
    // Text about an older upload may describe slides that are gone.
    const row = (explained ?? []).filter((item) => item.resource_id === file.id && item.resource_version_id === file.active_version_id)
      .sort((a, b) => Number(b.status === 'approved') - Number(a.status === 'approved'))[0];
    const about = own.find((source) => source.version === file.active_version_id)?.tag ?? '';
    const pages = row ? explanationPages(row.overview, row.sections_json, about) : [];
    if (pages.length) extra.push({ letter: 'E', title: file.title as string, category: 'explanation', version: file.active_version_id as string, pages });
  }
  return [...own, ...tagSources(extra)];
}

export type Syllabus = { text: string; files: Array<{ name: string; data: Buffer }>; others: string[] };

/** What the syllabus section says about this subject, with the topics Admin listed under this chapter. */
export async function chapterSyllabus(db: SupabaseClient, unitId: string, subjectId: string): Promise<Syllabus> {
  const [topics, revisions, units] = await Promise.all([
    db.from('topics').select('id, name, description, unit_id, chapter_coverage, status').eq('unit_id', unitId).neq('status', 'archived').order('sort_order').limit(300),
    db.from('syllabus_revisions').select('id, exam_type, title, instructions, status, document_id, updated_at').eq('subject_id', subjectId).neq('status', 'archived').order('updated_at', { ascending: false }).limit(20),
    db.from('units').select('id, name, unit_number').eq('subject_id', subjectId).neq('status', 'archived').order('unit_number').limit(100),
  ]);
  if (topics.error || revisions.error || units.error) throw new LearningError(503, 'The syllabus could not be read. Please try again.');
  // The published syllabus of each exam, or the newest draft when nothing is published yet.
  const picked = ['mid_sem', 'end_sem'].flatMap((exam) => {
    const own = (revisions.data ?? []).filter((row) => row.exam_type === exam);
    return own.find((row) => row.status === 'published') ?? own[0] ?? [];
  });
  const ids = picked.map((row) => row.id);
  const documentIds = picked.map((row) => row.document_id).filter(Boolean);
  const [items, documents] = await Promise.all([
    ids.length ? db.from('syllabus_items').select('syllabus_id, topic_id, included, note').in('syllabus_id', ids).limit(1000) : { data: [], error: null },
    documentIds.length ? db.from('syllabus_documents').select('id, file_name, file_kind, file_size').in('id', documentIds).not('verified_at', 'is', null) : { data: [], error: null },
  ]);
  if (items.error || documents.error) throw new LearningError(503, 'The syllabus could not be read. Please try again.');

  const lines: string[] = [];
  const notes = new Map((items.data ?? []).filter((item) => item.included && item.note).map((item) => [item.topic_id as string, String(item.note)]));
  const listed = (topics.data ?? []).filter((topic) => !topic.chapter_coverage || notes.has(topic.id));
  if (listed.length) lines.push('TOPICS LISTED UNDER THIS CHAPTER:', ...listed.map((topic) => `- ${topic.chapter_coverage ? 'Whole chapter' : topic.name}${topic.description ? `: ${topic.description}` : ''}${notes.has(topic.id) ? ` (${notes.get(topic.id)})` : ''}`));
  for (const row of picked) if (String(row.instructions).trim()) lines.push(`${row.exam_type === 'mid_sem' ? 'MID-SEM' : 'END-SEM'} SYLLABUS "${row.title}": ${row.instructions}`);

  const files: Syllabus['files'] = [];
  for (const document of documents.data ?? []) {
    const { data, error } = await db.storage.from('syllabus-documents').download(`${document.id}/syllabus.${document.file_kind}`);
    if (error || !data) continue;
    const bytes = Buffer.from(await data.arrayBuffer());
    const text = syllabusText(bytes, document.file_kind);
    if (text) lines.push(`UPLOADED SYLLABUS FILE:\n${text.slice(0, 40000)}`);
    else if (document.file_kind === 'pdf' && bytes.length < 8 * 1024 * 1024) files.push({ name: 'syllabus.pdf', data: bytes });
  }
  return {
    text: lines.join('\n').slice(0, 70000),
    files: files.slice(0, 2),
    others: (units.data ?? []).filter((unit) => unit.id !== unitId).map((unit) => `${unit.unit_number}. ${unit.name}`),
  };
}
