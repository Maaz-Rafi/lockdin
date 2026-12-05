import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from './server';

const CHUNK = 150;

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function mustOk(error: { message?: string; code?: string } | null, action: string) {
  if (!error) return;
  console.warn('cascade delete step failed', { action, code: error.code || 'unknown' });
  throw new LearningError(503, `Could not remove dependent data while deleting ${action}.`);
}

async function removeStoragePaths(
  db: SupabaseClient,
  bucket: string,
  paths: (string | null | undefined)[],
) {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p && p.trim())))];
  for (const batch of chunks(unique, 100)) {
    const { error } = await db.storage.from(bucket).remove(batch);
    if (error) {
      console.warn('cascade storage cleanup warning', { bucket, count: batch.length });
    }
  }
}

export async function deleteResourcesCascade(db: SupabaseClient, resourceIds: string[]) {
  const ids = [...new Set(resourceIds.filter(Boolean))];
  if (!ids.length) return;

  const versions: { id: string; original_path: string | null }[] = [];
  for (const batch of chunks(ids)) {
    const { data, error } = await db
      .from('resource_versions')
      .select('id,original_path')
      .in('resource_id', batch);
    mustOk(error, 'material versions');
    if (data) versions.push(...data);
  }

  const versionIds = versions.map((v) => v.id);
  const pagePaths: string[] = [];
  for (const batch of chunks(versionIds)) {
    const { data, error } = await db
      .from('resource_pages')
      .select('object_path')
      .in('version_id', batch);
    mustOk(error, 'material pages');
    if (data) pagePaths.push(...data.map((p) => p.object_path));
  }

  for (const batch of chunks(ids)) {
    const { error: unlinkErr } = await db
      .from('resources')
      .update({ active_version_id: null, pending_version_id: null })
      .in('id', batch);
    mustOk(unlinkErr, 'material active version link');

    const { error: chunkErr } = await db.from('document_chunks').delete().in('resource_id', batch);
    mustOk(chunkErr, 'document chunks');
  }

  for (const batch of chunks(versionIds)) {
    const { error: jobErr } = await db.from('resource_jobs').delete().in('version_id', batch);
    mustOk(jobErr, 'material processing jobs');

    const { error: pageErr } = await db.from('resource_pages').delete().in('version_id', batch);
    mustOk(pageErr, 'material preview pages');
  }

  await removeStoragePaths(
    db,
    'learning-originals',
    versions.map((v) => v.original_path),
  );
  await removeStoragePaths(db, 'learning-previews', pagePaths);

  for (const batch of chunks(ids)) {
    const { error: verErr } = await db.from('resource_versions').delete().in('resource_id', batch);
    mustOk(verErr, 'material version rows');

    const { error: resErr } = await db.from('resources').delete().in('id', batch);
    mustOk(resErr, 'materials');
  }
}

export async function deleteTopicsCascade(db: SupabaseClient, topicIds: string[]) {
  const ids = [...new Set(topicIds.filter(Boolean))];
  if (!ids.length) return;

  for (const batch of chunks(ids)) {
    const { error: covErr } = await db
      .from('syllabus_coverage_items')
      .delete()
      .in('topic_id', batch);
    mustOk(covErr, 'syllabus coverage items');

    const { error: progErr } = await db
      .from('student_topic_progress')
      .delete()
      .in('topic_id', batch);
    mustOk(progErr, 'topic progress');

    const { error: bankErr } = await db
      .from('battle_bank')
      .update({ topic_id: null })
      .in('topic_id', batch);
    mustOk(bankErr, 'topic question links');

    const { error: battleErr } = await db
      .from('ranked_battles')
      .update({ topic_id: null })
      .in('topic_id', batch);
    mustOk(battleErr, 'topic battle links');

    const { error: topicErr } = await db.from('topics').delete().in('id', batch);
    mustOk(topicErr, 'topics');
  }
}

export async function deleteBattleQuestionsCascade(db: SupabaseClient, questionIds: string[]) {
  const ids = [...new Set(questionIds.filter(Boolean))];
  if (!ids.length) return;
  for (const batch of chunks(ids)) {
    const { error: roundErr } = await db
      .from('ranked_battle_questions')
      .delete()
      .in('question_id', batch);
    mustOk(roundErr, 'battle round references');

    const { error: bankErr } = await db.from('battle_bank').delete().in('id', batch);
    mustOk(bankErr, 'battle questions');
  }
}

export async function deleteChaptersCascade(db: SupabaseClient, chapterIds: string[]) {
  const ids = [...new Set(chapterIds.filter(Boolean))];
  if (!ids.length) return;

  const topicIds: string[] = [];
  const resourceIds: string[] = [];
  for (const batch of chunks(ids)) {
    const { data: topics, error: tErr } = await db.from('topics').select('id').in('unit_id', batch);
    mustOk(tErr, 'chapter topics');
    if (topics) topicIds.push(...topics.map((t) => t.id));

    const { data: resources, error: rErr } = await db
      .from('resources')
      .select('id')
      .in('unit_id', batch);
    mustOk(rErr, 'chapter materials');
    if (resources) resourceIds.push(...resources.map((r) => r.id));
  }

  await deleteTopicsCascade(db, topicIds);
  await deleteResourcesCascade(db, resourceIds);

  for (const batch of chunks(ids)) {
    const { data: bankRows, error: bankSelErr } = await db
      .from('battle_bank')
      .select('id')
      .in('chapter_id', batch);
    mustOk(bankSelErr, 'chapter question bank');
    if (bankRows?.length) {
      await deleteBattleQuestionsCascade(
        db,
        bankRows.map((row) => row.id),
      );
    }

    const { error: battleErr } = await db
      .from('ranked_battles')
      .update({ chapter_id: null, topic_id: null })
      .in('chapter_id', batch);
    mustOk(battleErr, 'chapter battle history');

    const { error: unitErr } = await db.from('units').delete().in('id', batch);
    mustOk(unitErr, 'chapters');
  }
}

export async function deleteRescuePapersCascade(db: SupabaseClient, paperIds: string[]) {
  const ids = [...new Set(paperIds.filter(Boolean))];
  if (!ids.length) return;
  for (const batch of chunks(ids)) {
    const { error: attErr } = await db.from('rescue_attempts').delete().in('paper_id', batch);
    mustOk(attErr, 'rescue attempts');

    const { error: activeErr } = await db
      .from('rescue_papers')
      .update({ active_version: null })
      .in('id', batch);
    mustOk(activeErr, 'rescue active paper version');

    const { error: verErr } = await db.from('rescue_versions').delete().in('paper_id', batch);
    mustOk(verErr, 'rescue paper versions');

    const { error: papErr } = await db.from('rescue_papers').delete().in('id', batch);
    mustOk(papErr, 'rescue papers');
  }
}

export async function deleteRescueFilesCascade(db: SupabaseClient, fileIds: string[]) {
  const ids = [...new Set(fileIds.filter(Boolean))];
  if (!ids.length) return;
  const previewPaths: string[] = [];
  for (const fileId of ids) {
    const { data: list } = await db.storage.from('rescue-private').list(fileId, { limit: 300 });
    if (list?.length) {
      for (const obj of list) previewPaths.push(`${fileId}/${obj.name}`);
    }
  }
  await removeStoragePaths(db, 'rescue-private', [...ids, ...previewPaths]);
  for (const batch of chunks(ids)) {
    const { error } = await db.from('rescue_files').delete().in('id', batch);
    mustOk(error, 'rescue files');
  }
}

export async function deleteSubjectCascade(db: SupabaseClient, subjectId: string) {
  const { data: units, error: unitSelErr } = await db
    .from('units')
    .select('id')
    .eq('subject_id', subjectId);
  mustOk(unitSelErr, 'subject chapters');
  if (units?.length) {
    await deleteChaptersCascade(
      db,
      units.map((u) => u.id),
    );
  }

  const { data: remResources, error: resSelErr } = await db
    .from('resources')
    .select('id')
    .eq('subject_id', subjectId);
  mustOk(resSelErr, 'subject materials');
  if (remResources?.length) {
    await deleteResourcesCascade(
      db,
      remResources.map((r) => r.id),
    );
  }

  const { error: sylErr } = await db.from('syllabus_revisions').delete().eq('subject_id', subjectId);
  mustOk(sylErr, 'subject syllabi');

  const { error: semErr } = await db.from('semester_subjects').delete().eq('subject_id', subjectId);
  mustOk(semErr, 'semester assignments');

  const { error: postErr } = await db
    .from('community_posts')
    .update({ subject_id: null })
    .eq('subject_id', subjectId);
  mustOk(postErr, 'community posts');

  const { data: papers, error: pSelErr } = await db
    .from('rescue_papers')
    .select('id')
    .eq('subject_id', subjectId);
  mustOk(pSelErr, 'subject rescue papers');
  if (papers?.length) {
    await deleteRescuePapersCascade(
      db,
      papers.map((p) => p.id),
    );
  }

  const { data: rFiles, error: fSelErr } = await db
    .from('rescue_files')
    .select('id')
    .eq('subject_id', subjectId);
  mustOk(fSelErr, 'subject rescue files');
  if (rFiles?.length) {
    await deleteRescueFilesCascade(
      db,
      rFiles.map((f) => f.id),
    );
  }

  const { error: checkErr } = await db.from('rescue_checks').delete().eq('subject_id', subjectId);
  mustOk(checkErr, 'rescue checklist items');

  const { error: rSubErr } = await db.from('rescue_subjects').delete().eq('subject_id', subjectId);
  mustOk(rSubErr, 'rescue subject configuration');

  const { error: battleErr } = await db
    .from('ranked_battles')
    .delete()
    .eq('subject_id', subjectId);
  mustOk(battleErr, 'subject battles');

  const { data: bankRows, error: bankSelErr } = await db
    .from('battle_bank')
    .select('id')
    .eq('subject_id', subjectId);
  mustOk(bankSelErr, 'subject question bank');
  if (bankRows?.length) {
    await deleteBattleQuestionsCascade(
      db,
      bankRows.map((row) => row.id),
    );
  }

  const { error: subErr } = await db.from('subjects').delete().eq('id', subjectId);
  mustOk(subErr, 'subject');
}
