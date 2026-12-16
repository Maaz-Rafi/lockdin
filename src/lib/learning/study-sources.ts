import 'server-only';
import { documentId } from './private-documents';
import { canPreview } from './policy.mjs';
import { LearningError, type StudentContext } from './server';
import { getEffectiveStudentSemester } from './semester-scope';

export const studyUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export type StudySource = { id: string; title: string; version: string | null; chapterId?: string; chapterName?: string; chapterNumber?: number; content?: string; privateDocument?: boolean; freePreview?: boolean };
export type Passage = {
  resource_id: string;
  version_id: string | null;
  page_number: number | null;
  paragraph?: number;
  content: string;
  score: number;
  label?: string;
};

export async function authorisedSources(context: StudentContext, ids: string[]): Promise<StudySource[]> {
  if (!ids.length) return [];
  const privateIds = ids.flatMap(id => documentId(id) || []);
  const [resources, personal, documents] = await Promise.all([
    context.db.from('resources')
      .select('id,title,subject_id,unit_id,status,file_kind,category,preview_enabled,distribution_approved,distribution_permission,requires_subscription,is_ai_enabled,active_version_id')
      .in('id', ids),
    context.db.from('study_personal_sources').select('id,title,content')
      .eq('user_id', context.profile.id).in('id', ids),
    privateIds.length ? context.db.from('study_personal_documents').select('id,title')
      .eq('user_id', context.profile.id).eq('status', 'ready').in('id', privateIds) : { data: [], error: null },
  ]);
  if (resources.error || personal.error || documents.error) throw new LearningError(503, 'Selected sources could not be verified.');
  const effective = await getEffectiveStudentSemester(context.db, context.profile);
  const candidates = (resources.data || []).filter(resource =>
    resource.is_ai_enabled && resource.file_kind !== 'link' && canPreview(resource, context.paid)
    && effective.allowedSubjectIds.has(resource.subject_id));
  const subjects = [...new Set(candidates.map(resource => resource.subject_id))];
  const chapters = [...new Set(candidates.map(resource => resource.unit_id).filter(Boolean))];
  const [subjectRows, chapterRows] = await Promise.all([
    subjects.length ? context.db.from('subjects').select('id').eq('status', 'published').in('id', subjects) : { data: [], error: null },
    chapters.length ? context.db.from('units').select('id,subject_id,name,unit_number').eq('status', 'published').in('id', chapters) : { data: [], error: null },
  ]);
  if (subjectRows.error || chapterRows.error) throw new LearningError(503, 'Source publication could not be verified.');
  const published = new Set(subjectRows.data?.map(subject => subject.id));
  const parent = new Map(chapterRows.data?.map(chapter => [chapter.id, chapter]));
  const result = new Map<string, StudySource>();
  for (const resource of candidates) {
    const chapter = parent.get(resource.unit_id);
    if (published.has(resource.subject_id) && (!resource.unit_id || chapter?.subject_id === resource.subject_id))
      result.set(resource.id, { id: resource.id, title: resource.title, version: resource.active_version_id,
        freePreview: canPreview(resource, false), chapterId: resource.unit_id, chapterName: chapter?.name, chapterNumber: chapter?.unit_number });
  }
  for (const note of personal.data || [])
    result.set(note.id, { id: note.id, title: note.title, version: null, content: note.content });
  for (const doc of documents.data || []) {
    const id = `document-${doc.id}`;
    result.set(id, { id, title: doc.title, version: doc.id, privateDocument: true });
  }
  if (ids.some(id => !result.has(id)))
    throw new LearningError(403, 'A selected source is no longer available. Update your selection and send a new question.', 'AI_SOURCE_CHANGED');
  return ids.map(id => result.get(id)!);
}

export function sourceVersions(sources: StudySource[]) {
  return sources.flatMap(source => source.version ? [source.version] : []);
}
