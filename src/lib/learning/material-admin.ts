import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  allowedMaterialFormat,
  isMaterialCategory,
  materialFormat,
  materialFormats,
} from './materials.mjs';
import { documentLimits } from './limits.mjs';
import { audit, adminContext, body, failure, json, LearningError } from './server';
import { invalidateLearningMetadata } from './cache-tags';
import { deleteResourcesCascade } from './cascade-delete';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const resourceId = /^[a-zA-Z0-9_-]{1,100}$/;
const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

function rights(value: unknown, category: string) {
  const input = (value || {}) as Record<string, unknown>;
  const approved = input.approved === true;
  const download =
    approved && category === 'professor' && input.download === true;
  return {
    approved,
    download,
    attribution: text(input.attribution).slice(0, 240),
    statement: approved
      ? text(input.statement).slice(0, 2000) ||
        'Administrator confirmed permission to publish this file on LOCKD.IN.'
      : '',
  };
}

function requireRights(
  permission: ReturnType<typeof rights>,
  category: string,
) {
  if (!permission.approved || !permission.statement)
    throw new LearningError(
      422,
      'Confirm permission to publish this file.',
      'MATERIAL_PERMISSION',
    );
  if (
    ['professor', 'teacher', 'student'].includes(category) &&
    !permission.attribution
  )
    throw new LearningError(
      422,
      'Enter the professor or source name before publishing.',
      'MATERIAL_ATTRIBUTION',
    );
}

async function placement(
  db: SupabaseClient,
  subjectId: unknown,
  chapterId: unknown,
  publish: boolean,
  semesterId?: unknown,
) {
  if (!uuid.test(text(subjectId)))
    throw new LearningError(422, 'Select a subject.');
  if (!uuid.test(text(chapterId)))
    throw new LearningError(422, 'Select a chapter.');
  const [subject, chapter] = await Promise.all([
    db.from('subjects').select('id,status,semester').eq('id', subjectId).maybeSingle(),
    db
      .from('units')
      .select('id,subject_id,status')
      .eq('id', chapterId)
      .maybeSingle(),
  ]);
  if (subject.error || chapter.error)
    throw new LearningError(
      503,
      'The subject and chapter could not be verified.',
    );
  if (
    !subject.data ||
    !chapter.data ||
    chapter.data.subject_id !== subject.data.id
  )
    throw new LearningError(
      422,
      'Select a chapter that belongs to this subject.',
    );
  if (uuid.test(text(semesterId))) {
    const [semRes, linkRes] = await Promise.all([
      db.from('academic_semesters').select('id,semester_number').eq('id', text(semesterId)).maybeSingle(),
      db
        .from('semester_subjects')
        .select('subject_id')
        .eq('semester_id', text(semesterId))
        .eq('subject_id', subject.data.id)
        .maybeSingle(),
    ]);
    const linked = Boolean(linkRes.data);
    const numMatch = semRes.data && Number(subject.data.semester) === Number(semRes.data.semester_number);
    if (!semRes.error && semRes.data && !linked && !numMatch) {
      throw new LearningError(
        422,
        'The selected subject does not belong to the active semester filter.',
      );
    }
  }
  if (
    publish &&
    (subject.data.status !== 'published' || chapter.data.status !== 'published')
  )
    throw new LearningError(
      422,
      'Publish the subject and chapter first, or save these files as drafts.',
    );
}

function saveError(error: { code?: string }, operation: string) {
  if (['23505', 'P0001'].includes(error.code || ''))
    return new LearningError(
      409,
      'This upload or resource has changed. Refresh the manager and retry.',
    );
  if (error.code === '23503')
    return new LearningError(
      422,
      'The selected chapter or file no longer exists.',
    );
  if (error.code === '23514')
    return new LearningError(
      422,
      'Check the category, file type, and publication permission.',
    );
  console.warn('chapter material save failed', {
    operation,
    sqlState: /^[A-Z0-9]{5}$/.test(error.code || '') ? error.code : 'unknown',
  });
  return new LearningError(
    503,
    'The resource could not be saved. Retry the affected file.',
  );
}

export function storedObjectMatches(
  info: unknown,
  version: { file_size: number; mime_type: string },
) {
  const details = info as {
    size?: number;
    contentType?: string;
    metadata?: { size?: number; mimetype?: string };
  } | null;
  const mime = details?.contentType || details?.metadata?.mimetype;
  return (
    Number(details?.size ?? details?.metadata?.size) ===
      Number(version.file_size) &&
    (!mime || mime === version.mime_type)
  );
}

export async function manageMaterials(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request);
    const stage = request.method === 'POST';
    const versionId = text(input.versionId);
    const explicitId = text(input.resourceId);
    const id = explicitId || versionId;
    if (!resourceId.test(id) || (stage && !uuid.test(versionId)))
      throw new LearningError(422, 'The upload identifier is invalid.');
    const { data: current, error: lookupError } = await db
      .from('resources')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (lookupError) throw saveError(lookupError, 'lookup');
    if ((!stage || explicitId) && !current)
      throw new LearningError(404, 'Resource not found.');

    if (request.method === 'DELETE') {
      if (input.confirmed !== true)
        throw new LearningError(400, 'Confirm permanent deletion before removing this material.');
      await deleteResourcesCascade(db, [id]);
      invalidateLearningMetadata('resources');
      await audit(db, actor, 'delete', 'resources', id);
      return json({ success: true });
    }

    if (stage) {
      const replacement = Boolean(explicitId);
      const category = replacement ? current.category : text(input.category);
      if (!isMaterialCategory(category))
        throw new LearningError(
          422,
          'Choose one of the three note categories before uploading.',
        );
      const subjectId = replacement
        ? current.subject_id
        : text(input.subjectId);
      const chapterId = replacement ? current.unit_id : text(input.chapterId);
      const title = replacement ? current.title : text(input.title);
      const fileName = text(input.fileName).replace(/[\\/\x00-\x1f\x7f]/g, '_');
      const fileSize = Number(input.fileSize);
      const kind = materialFormat(fileName) as
        | keyof typeof materialFormats
        | null;
      const limits = documentLimits();
      if (!title || title.length > 240)
        throw new LearningError(422, 'Enter a title of 1–240 characters.');
      if (
        !kind ||
        fileName.length > 240 ||
        !allowedMaterialFormat(category, kind)
      )
        throw new LearningError(
          422,
          'This file type is not supported for the selected category.',
          'MATERIAL_FILE_TYPE',
        );
      if (
        !Number.isSafeInteger(fileSize) ||
        fileSize < 1 ||
        fileSize > limits.maxUploadBytes
      )
        throw new LearningError(
          422,
          `Choose a nonempty file up to ${limits.maxUploadMb} MB.`,
        );
      const publish = input.publish === true;
      if (replacement && current.status === 'published' && !publish)
        throw new LearningError(
          422,
          'Unpublish this material before replacing it as a draft.',
        );
      const permission = rights(input.permission, category);
      if (publish || current?.status === 'published')
        requireRights(permission, category);
      await placement(
        db,
        subjectId,
        chapterId,
        publish && current?.status !== 'published',
        replacement ? undefined : input.semesterId,
      );
      const { data, error } = await db.rpc('stage_chapter_material', {
        p_id: id,
        p_version: versionId,
        p_actor: actor,
        p_permission: permission,
        p_item: {
          subject_id: subjectId,
          unit_id: chapterId,
          title,
          category,
          file_kind: kind,
          file_name: fileName,
          file_size: fileSize,
          mime_type: materialFormats[kind],
          publish_requested: publish,
          is_ai_enabled: input.isAiEnabled !== false,
          expected_update: current?.updated_at ?? null,
        },
      });
      if (error) throw saveError(error, 'stage');
      const version = Array.isArray(data) ? data[0] : data;
      const result = {
        resourceId: id,
        versionId,
        status: version.status,
        publishRequested: version.publish_requested,
      };
      if (version.status !== 'uploading') return json(result);
      const bucket = db.storage.from('learning-originals');
      const uploaded = await bucket.info(version.original_path);
      if (!uploaded.error && storedObjectMatches(uploaded.data, version))
        return json({ ...result, status: 'uploaded' });
      const ticket = await bucket.createSignedUploadUrl(version.original_path, {
        upsert: false,
      });
      if (ticket.error)
        throw new LearningError(
          503,
          'The upload ticket could not be issued. Retry this file.',
        );
      return json({
        ...result,
        path: version.original_path,
        token: ticket.data.token,
        mimeType: version.mime_type,
      });
    }

    const category = text(input.category) || current.category;
    if (category !== current.category && !isMaterialCategory(category))
      throw new LearningError(422, 'Choose a note category.');
    if (
      isMaterialCategory(category) &&
      !allowedMaterialFormat(category, current.file_kind)
    )
      throw new LearningError(
        422,
        'The current file does not fit this category. Choose a compatible category or upload a new material.',
      );
    const status = text(input.status) || current.status;
    if (!['draft', 'published', 'archived'].includes(status))
      throw new LearningError(422, 'Choose a valid publication status.');
    const title = input.title === undefined ? current.title : text(input.title);
    if (!title || title.length > 240)
      throw new LearningError(422, 'Enter a title of 1–240 characters.');
    const subjectId = text(input.subjectId) || current.subject_id;
    const chapterId = text(input.chapterId) || current.unit_id;
    const moving =
      subjectId !== current.subject_id || chapterId !== current.unit_id;
    if (current.pending_version_id && (moving || category !== current.category))
      throw new LearningError(
        409,
        'Finish processing the current upload before moving or changing its category.',
      );
    const publishing =
      status === 'published' && (current.status !== 'published' || moving);
    if (moving || (publishing && current.file_kind !== 'link'))
      await placement(db, subjectId, chapterId, status === 'published');
    const permission =
      input.permission !== undefined
        ? rights(input.permission, category)
        : category !== current.category
          ? rights(
              {
                approved: current.distribution_approved,
                attribution: current.source_attribution,
                statement: current.distribution_permission,
              },
              category,
            )
          : null;
    if (status === 'published') {
      requireRights(
        permission || {
          approved: current.distribution_approved,
          attribution: current.source_attribution,
          statement: current.distribution_permission,
          download: false,
        },
        category,
      );
      if (current.file_kind !== 'link') {
        const ready = await db
          .from('resource_versions')
          .select('status')
          .eq('id', current.active_version_id)
          .maybeSingle();
        if (ready.error)
          throw new LearningError(503, 'File readiness could not be verified.');
        if (ready.data?.status !== 'ready')
          throw new LearningError(
            409,
            'Wait for file processing to finish before publishing.',
          );
      }
    }
    const { error } = await db.rpc('edit_chapter_material', {
      p_id: id,
      p_actor: actor,
      p_permission: permission,
      p_item: {
        expected_update: current.updated_at,
        subject_id: subjectId,
        unit_id: chapterId,
        cancel_publish: input.status === 'draft' || input.status === 'archived',
        title,
        category,
        status,
        description:
          input.description === undefined
            ? current.description
            : text(input.description).slice(0, 6000),
        is_ai_enabled:
          typeof input.isAiEnabled === 'boolean'
            ? input.isAiEnabled
            : current.is_ai_enabled,
        requires_subscription: isMaterialCategory(category)
          ? category !== 'professor'
          : current.requires_subscription,
      },
    });
    if (error) throw saveError(error, 'edit');
    if (typeof input.downloadEnabled === 'boolean') {
      await db.from('resources').update({ download_enabled: input.downloadEnabled }).eq('id', id);
    }
    return json({ success: true });
  } catch (error) {
    return failure(error);
  }
}
