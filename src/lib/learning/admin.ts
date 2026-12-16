import 'server-only';
import {
  adminContext,
  audit,
  body,
  failure,
  json,
  LearningError,
} from './server';
import { randomUUID } from 'node:crypto';
import { isMaterialCategory } from './materials.mjs';
import { invalidateLearningMetadata } from './cache-tags';

type Rule = 'text' | 'number' | 'bool' | 'date' | 'timestamp' | 'time' | 'url';
const definitions: Record<
  string,
  { table: string; fields: Record<string, Rule>; required: string[] }
> = {
  subjects: {
    table: 'subjects',
    fields: {
      name: 'text',
      code: 'text',
      slug: 'text',
      semester: 'number',
      credits: 'number',
      description: 'text',
      status: 'text',
      sort_order: 'number',
    },
    required: ['name', 'code', 'slug', 'semester'],
  },
  chapters: {
    table: 'units',
    fields: {
      subject_id: 'text',
      name: 'text',
      unit_number: 'number',
      display_label: 'text',
      description: 'text',
      status: 'text',
      sort_order: 'number',
    },
    required: ['subject_id', 'name', 'unit_number'],
  },
  topics: {
    table: 'topics',
    fields: {
      unit_id: 'text',
      name: 'text',
      description: 'text',
      status: 'text',
      sort_order: 'number',
    },
    required: ['unit_id', 'name'],
  },
  resources: {
    table: 'resources',
    fields: {
      subject_id: 'text',
      unit_id: 'text',
      title: 'text',
      description: 'text',
      category: 'text',
      file_kind: 'text',
      reference_url: 'url',
      source_attribution: 'text',
      distribution_permission: 'text',
      distribution_approved: 'bool',
      preview_enabled: 'bool',
      requires_subscription: 'bool',
      is_ai_enabled: 'bool',
      status: 'text',
    },
    required: ['subject_id', 'title'],
  },
  syllabi: {
    table: 'syllabus_revisions',
    fields: {
      subject_id: 'text',
      exam_type: 'text',
      title: 'text',
      instructions: 'text',
      status: 'text',
      sort_order: 'number',
    },
    required: ['subject_id', 'exam_type', 'title'],
  },
  'syllabus-items': {
    table: 'syllabus_items',
    fields: {
      syllabus_id: 'text',
      topic_id: 'text',
      included: 'bool',
      note: 'text',
      sort_order: 'number',
    },
    required: ['syllabus_id', 'topic_id'],
  },
  'exam-events': {
    table: 'exam_events',
    fields: {
      name: 'text',
      semester: 'number',
      exam_type: 'text',
      start_date: 'date',
      start_time: 'time',
      end_date: 'date',
      active: 'bool',
      status: 'text',
    },
    required: ['name', 'semester', 'exam_type', 'start_date'],
  },
  entitlements: {
    table: 'subscription_entitlements',
    fields: {
      student_id: 'text',
      starts_at: 'timestamp',
      expires_at: 'timestamp',
      revoked_at: 'timestamp',
      note: 'text',
    },
    required: ['student_id', 'starts_at', 'expires_at'],
  },
};
function validated(
  input: Record<string, unknown>,
  entity: string,
  create: boolean,
) {
  const spec = definitions[entity];
  if (!spec) throw new LearningError(404, 'Unknown management section.');
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (['id', 'action', 'confirmed'].includes(key)) continue;
    const rule = spec.fields[key];
    if (!rule) throw new LearningError(400, `Field ${key} cannot be changed.`);
    if (value === null || value === '') {
      result[key] = [
        'start_time',
        'end_date',
        'revoked_at',
        'unit_id',
        'reference_url',
      ].includes(key)
        ? null
        : '';
      continue;
    }
    if (rule === 'bool') {
      if (typeof value !== 'boolean')
        throw new LearningError(400, `Invalid ${key}.`);
      result[key] = value;
    } else if (rule === 'number') {
      if (
        !Number.isInteger(value) ||
        Number(value) < 0 ||
        Number(value) > 10000
      )
        throw new LearningError(400, `Invalid ${key}.`);
      result[key] = value;
    } else {
      if (typeof value !== 'string' || value.length > 6000)
        throw new LearningError(400, `Invalid ${key}.`);
      if (rule === 'timestamp' && !Number.isFinite(Date.parse(value)))
        throw new LearningError(400, `Invalid ${key}.`);
      if (
        rule === 'date' &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
          !Number.isFinite(Date.parse(value)) ||
          new Date(value).toISOString().slice(0, 10) !== value)
      )
        throw new LearningError(400, `Invalid ${key}.`);
      if (
        rule === 'time' &&
        !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)
      )
        throw new LearningError(400, 'Invalid start time.');
      if (rule === 'url') {
        let url: URL;
        try {
          url = new URL(value);
        } catch {
          throw new LearningError(400, 'Invalid study link.');
        }
        if (
          !['http:', 'https:'].includes(url.protocol) ||
          url.username ||
          url.password
        )
          throw new LearningError(400, 'Use an HTTP or HTTPS study link.');
      }
      result[key] = value.trim();
    }
  }
  if (
    create &&
    spec.required.some((key) => result[key] === undefined || result[key] === '')
  )
    throw new LearningError(400, 'Complete the required fields.');
  if (
    result.status &&
    !['draft', 'published', 'archived'].includes(String(result.status))
  )
    throw new LearningError(400, 'Invalid publication status.');
  if (
    result.category &&
    !['teacher', 'student', 'premium'].includes(String(result.category))
  )
    throw new LearningError(400, 'Invalid category.');
  if (
    result.file_kind &&
    !['pdf', 'pptx', 'link'].includes(String(result.file_kind))
  )
    throw new LearningError(400, 'Invalid file type.');
  return result;
}
export async function adminCollection(request: Request, entity: string) {
  try {
    const { db, actor } = await adminContext(request);
    const spec = definitions[entity];
    if (!spec) throw new LearningError(404, 'Unknown management section.');
    if (request.method === 'GET') {
      const { data, error } = await db.from(spec.table).select('*').limit(5000);
      if (error) throw new LearningError(503, 'Records could not be loaded.');
      return json({ records: data });
    }
    const input = await body(request),
      id = String(input.id || input.student_id || '');
    if (input.action === 'feature' && entity === 'exam-events') {
      const { error } = await db.rpc('feature_exam', { p_id: id });
      if (error)
        throw new LearningError(
          400,
          'Publish and activate the event before featuring it.',
        );
      invalidateLearningMetadata(entity);
      await audit(db, actor, 'feature', entity, id);
      return json({ success: true });
    }
    if (input.action === 'publish' && entity === 'syllabi') {
      const { error } = await db.rpc('publish_syllabus', { p_id: id });
      if (error)
        throw new LearningError(
          400,
          'Publish a draft with a verified document or included chapter coverage. All coverage entries must belong to published chapters and topics in this subject.',
        );
      invalidateLearningMetadata(entity);
      await audit(db, actor, 'publish', entity, id);
      return json({ success: true });
    }
    if (input.action === 'clone' && entity === 'syllabi') {
      const { data: source } = await db
        .from('syllabus_revisions')
        .select('*')
        .eq('id', id)
        .single();
      if (!source) throw new LearningError(404, 'Syllabus not found.');
      const next = randomUUID();
      const { error } = await db
        .from('syllabus_revisions')
        .insert({
          id: next,
          subject_id: source.subject_id,
          exam_type: source.exam_type,
          title: `${source.title} (revision)`,
          instructions: source.instructions,
          sort_order: source.sort_order,
          document_id: source.document_id,
        });
      if (error) throw new Error();
      const { data: items, error: ie } = await db
        .from('syllabus_items')
        .select('topic_id,included,note,sort_order')
        .eq('syllabus_id', id);
      if (ie) throw new Error();
      if (items?.length) {
        const { error } = await db
          .from('syllabus_items')
          .insert(items.map((i) => ({ ...i, syllabus_id: next })));
        if (error) {
          await db.from('syllabus_revisions').delete().eq('id', next);
          throw new Error();
        }
      }
      await audit(db, actor, 'clone', entity, next);
      return json({ success: true, id: next });
    }
    const primary = entity === 'entitlements' ? 'student_id' : 'id';
    const { data: existing } = id
      ? await db.from(spec.table).select('*').eq(primary, id).maybeSingle()
      : { data: null };
    if (
      entity === 'syllabi' &&
      existing && existing.status !== 'draft' &&
      !(existing.status === 'published' && input.status === 'archived' &&
        Object.keys(input).every(key => key === 'id' || key === 'status'))
    )
      throw new LearningError(
        409,
        'Create a draft revision before editing a published syllabus.',
      );
    if (entity === 'syllabus-items') {
      if (
        existing &&
        input.syllabus_id &&
        input.syllabus_id !== existing.syllabus_id
      )
        throw new LearningError(
          409,
          'A syllabus item cannot be moved to another revision.',
        );
      const parentId = String(existing?.syllabus_id || input.syllabus_id || '');
      const { data: parent } = await db
        .from('syllabus_revisions')
        .select('status')
        .eq('id', parentId)
        .maybeSingle();
      if (!parent || parent.status !== 'draft')
        throw new LearningError(
          409,
          'Only draft syllabus topics can be edited.',
        );
    }
    if (request.method === 'DELETE') {
      if (input.confirmed !== true || !existing)
        throw new LearningError(
          400,
          !existing
            ? 'This record no longer exists.'
            : 'Confirm permanent deletion before continuing.',
        );
      const {
        deleteChaptersCascade,
        deleteResourcesCascade,
        deleteSubjectCascade,
        deleteTopicsCascade,
      } = await import('./cascade-delete');
      if (entity === 'subjects') {
        await deleteSubjectCascade(db, id);
      } else if (entity === 'chapters') {
        await deleteChaptersCascade(db, [id]);
      } else if (entity === 'topics') {
        await deleteTopicsCascade(db, [id]);
      } else if (entity === 'resources') {
        await deleteResourcesCascade(db, [id]);
      } else {
        const { error } = await db.from(spec.table).delete().eq(primary, id);
        if (error)
          throw new LearningError(
            409,
            'This record is referenced by other records and could not be deleted.',
          );
      }
      invalidateLearningMetadata(entity);
      await audit(db, actor, 'delete', entity, id);
      return json({ success: true });
    }
    if (request.method === 'POST' && entity === 'subjects' && input.action === 'bulk') {
      const items = Array.isArray(input.items) ? input.items : [];
      if (!items.length || items.length > 50) {
        throw new LearningError(400, 'Provide between 1 and 50 subjects to bulk add.');
      }
      const semesterNumber = Number(input.semester ?? 1);
      const targetSemesterId = typeof input.semester_id === 'string' ? input.semester_id.trim() : '';
      const defaultStatus = ['draft', 'published'].includes(String(input.status)) ? String(input.status) : 'draft';
      const { data: existingSubs } = await db.from('subjects').select('code,slug,sort_order').limit(5000);
      const usedCodes = new Set((existingSubs ?? []).map((s) => String(s.code).toLowerCase()));
      const usedSlugs = new Set((existingSubs ?? []).map((s) => String(s.slug).toLowerCase()));
      let nextOrder = Math.max(0, ...(existingSubs ?? []).map((s) => Number(s.sort_order ?? 0))) + 1;

      const created: unknown[] = [];
      const skipped: string[] = [];
      for (const rawItem of items as Array<Record<string, unknown>>) {
        const code = String(rawItem.code ?? '').trim().toUpperCase();
        const name = String(rawItem.name ?? '').trim();
        if (!code || !name) continue;
        const slug = String(rawItem.slug ?? `${code}-${name}`)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 80);
        if (usedCodes.has(code.toLowerCase()) || usedSlugs.has(slug)) {
          skipped.push(`${code} (${name})`);
          continue;
        }
        const credits = rawItem.credits !== undefined && rawItem.credits !== null && rawItem.credits !== ''
          ? Math.min(20, Math.max(0, Number(rawItem.credits)))
          : null;
        const { data: ins, error: insErr } = await db
          .from('subjects')
          .insert({
            code,
            name,
            slug,
            semester: semesterNumber,
            credits: Number.isFinite(credits) ? credits : null,
            description: String(rawItem.description ?? '').trim(),
            status: defaultStatus,
            sort_order: nextOrder++,
          })
          .select('*')
          .single();
        if (insErr || !ins) {
          skipped.push(`${code} (${name})`);
          continue;
        }
        usedCodes.add(code.toLowerCase());
        usedSlugs.add(slug);
        if (targetSemesterId) {
          await db.from('semester_subjects').insert({
            semester_id: targetSemesterId,
            subject_id: ins.id,
            sort_order: nextOrder,
          });
        }
        created.push(ins);
      }
      invalidateLearningMetadata('subjects');
      invalidateLearningMetadata('semesters');
      await audit(db, actor, 'bulk-create', 'subjects', targetSemesterId || 'bulk');
      return json({ created, skipped });
    }
    if (!['POST', 'PATCH'].includes(request.method))
      throw new LearningError(405, 'Method not allowed.');
    const payload = validated(input, entity, request.method === 'POST');
    if (entity === 'resources') {
      if (isMaterialCategory(existing?.category))
        throw new LearningError(409, 'Use the materials manager to edit this resource.');
      const next = { ...existing, ...payload };
      if (next.category !== 'teacher' || next.file_kind !== 'pptx')
        payload.requires_subscription = true;
      if (
        existing &&
        ((payload.subject_id && payload.subject_id !== existing.subject_id) ||
          (payload.unit_id && payload.unit_id !== existing.unit_id))
      ) {
        if (next.unit_id) {
          const { data: chapter } = await db
            .from('units')
            .select('subject_id')
            .eq('id', next.unit_id)
            .single();
          if (chapter?.subject_id !== next.subject_id)
            throw new LearningError(
              400,
              'Chapter must belong to this subject.',
            );
        }
      }
      if (
        existing?.active_version_id &&
        payload.file_kind &&
        payload.file_kind !== existing.file_kind
      )
        throw new LearningError(
          400,
          'Create a separate resource when changing file type.',
        );
    }
    if (entity === 'entitlements') {
      const { data: student } = await db
        .from('profiles')
        .select('role')
        .eq('id', id)
        .maybeSingle();
      if (student?.role !== 'student')
        throw new LearningError(400, 'Choose an existing student account.');
      payload.granted_by = actor;
    }
    if (entity === 'syllabi' && payload.status === 'published')
      throw new LearningError(
        400,
        'Use Publish after reviewing the syllabus document and chapter coverage.',
      );
    if (entity === 'syllabi' && existing?.document_id &&
      ((payload.subject_id && payload.subject_id !== existing.subject_id) ||
       (payload.exam_type && payload.exam_type !== existing.exam_type))) {
      throw new LearningError(409, 'Remove the syllabus document before changing the subject or exam type.');
    }
    const query =
      entity === 'entitlements'
        ? db.from(spec.table).upsert(payload, { onConflict: 'student_id' })
        : request.method === 'POST'
          ? db.from(spec.table).insert(payload)
          : db.from(spec.table).update(payload).eq(primary, id);
    if (entity === 'syllabi' && request.method === 'PATCH' && existing) query.eq('status', existing.status);
    const { data, error } = await query.select('*').single();
    if (error) {
      if (error.code === '23505') {
        throw new LearningError(409, 'A record with that unique code or slug already exists.');
      }
      throw new LearningError(
        400,
        'Could not save. Check required fields, unique codes, dates, distribution approval, chapter assignment, and file readiness.',
      );
    }
    if (request.method === 'POST' && entity === 'subjects' && typeof input.semester_id === 'string' && input.semester_id.trim()) {
      await db.from('semester_subjects').upsert(
        {
          semester_id: input.semester_id.trim(),
          subject_id: String(data.id),
          sort_order: Number(data.sort_order ?? 0),
        },
        { onConflict: 'semester_id,subject_id' },
      );
      invalidateLearningMetadata('semesters');
    }
    invalidateLearningMetadata(entity);
    await audit(
      db,
      actor,
      request.method === 'POST' ? 'create' : 'update',
      entity,
      String(data[primary]),
    );
    return json({ record: data });
  } catch (error) {
    return failure(error);
  }
}
