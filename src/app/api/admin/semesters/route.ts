import { invalidateLearningMetadata } from '@/lib/learning/cache-tags';
import {
  isMissingSemesterTableError,
  isUuid,
  sortSemesters,
  validateSemesterPayload,
  validateSubjectAssignments,
} from '@/lib/learning/semesters.mjs';
import {
  adminContext,
  audit,
  body,
  failure,
  json,
  LearningError,
} from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const [batchesRes, semestersRes, linksRes, subjectsRes, chaptersRes, resourcesRes, schedulesRes] =
      await Promise.all([
        db.from('batches').select('*').order('sort_order', { ascending: true }),
        db.from('academic_semesters').select('*').limit(500),
        db.from('semester_subjects').select('semester_id,subject_id,sort_order,created_at').limit(5000),
        db.from('subjects').select('id,name,code,slug,semester,credits,description,status,sort_order').limit(5000),
        db.from('units').select('id,subject_id,status').limit(5000),
        db.from('resources').select('id,subject_id,status').limit(5000),
        db.from('batch_semester_rollouts').select('*'),
      ]);

    if (subjectsRes.error || chaptersRes.error || resourcesRes.error) {
      throw new LearningError(503, 'Academic records could not be loaded.');
    }

    const subjects = [...(subjectsRes.data ?? [])].sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
    const statsBySubject: Record<string, { chapters: number; resources: number }> = {};
    for (const subject of subjects) statsBySubject[subject.id] = { chapters: 0, resources: 0 };
    for (const chapter of chaptersRes.data ?? []) {
      const bucket = statsBySubject[chapter.subject_id];
      if (bucket) bucket.chapters += 1;
    }
    for (const resource of resourcesRes.data ?? []) {
      const bucket = statsBySubject[resource.subject_id];
      if (bucket) bucket.resources += 1;
    }

    if (isMissingSemesterTableError(semestersRes.error) || isMissingSemesterTableError(linksRes.error)) {
      return json({
        migrationRequired: true,
        batches: [],
        semesters: [],
        assignments: [],
        subjects,
        statsBySubject,
        rolloutSchedules: [],
      });
    }

    if (semestersRes.error || linksRes.error) {
      throw new LearningError(503, 'Semesters could not be loaded.');
    }

    const semesters = sortSemesters(semestersRes.data ?? []);
    const assignments = [...(linksRes.data ?? [])].sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
    const linkedIds = new Set(assignments.map((l) => String(l.subject_id)));
    const unassignedSubjectsCount = subjects.filter((s) => !linkedIds.has(String(s.id))).length;

    return json({
      migrationRequired: false,
      batches: batchesRes.error ? [] : (batchesRes.data ?? []),
      semesters,
      assignments,
      subjects,
      statsBySubject,
      rolloutSchedules: schedulesRes.error ? [] : (schedulesRes.data ?? []),
      unassignedSubjectsCount,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 64000);
    const action = String(input.action ?? '');

    if (action === 'create-batch') {
      const name = String(input.name ?? '').trim();
      if (!name || name.length > 80) throw new LearningError(400, 'Enter a valid batch name (1–80 chars).');
      const rawSlug = String(input.slug ?? name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const slug = rawSlug || `batch-${Date.now()}`;
      const description = String(input.description ?? '').trim().slice(0, 400);
      const sortOrder = Number.isInteger(Number(input.sort_order)) ? Number(input.sort_order) : 0;

      const { data, error } = await db
        .from('batches')
        .insert({ name, slug, description, sort_order: sortOrder, status: 'active' })
        .select('*')
        .single();
      if (error) {
        if (error.code === '23505') throw new LearningError(409, 'A batch with that name already exists.');
        throw new LearningError(400, 'Batch could not be created.');
      }
      invalidateLearningMetadata('semesters');
      await audit(db, actor, 'create-batch', 'batches', String(data.id));
      return json({ batch: data }, 201);
    }

    if (action === 'archive-batch') {
      const batchId = String(input.id ?? input.batch_id ?? '').trim();
      const status = input.status === 'active' ? 'active' : 'archived';
      if (!isUuid(batchId)) throw new LearningError(400, 'Choose a valid batch.');
      const { data, error } = await db
        .from('batches')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', batchId)
        .select('*')
        .single();
      if (error || !data) throw new LearningError(404, 'Batch was not found.');
      invalidateLearningMetadata('semesters');
      await audit(db, actor, `batch-${status}`, 'batches', batchId);
      return json({ batch: data });
    }

    if (action === 'create') {
      const parsed = validateSemesterPayload(input, true);
      if (!parsed.ok || !parsed.data) {
        throw new LearningError(400, parsed.error || 'Invalid semester details.');
      }
      if (parsed.data.batch_id) {
        const { data: batchRow } = await db
          .from('batches')
          .select('id, name')
          .eq('id', parsed.data.batch_id)
          .maybeSingle();
        if (!batchRow) throw new LearningError(400, 'Selected batch does not exist.');
        parsed.data.batch_label = batchRow.name;
      }
      if (parsed.data.is_current) {
        let q = db.from('academic_semesters').update({ is_current: false }).eq('is_current', true);
        if (parsed.data.batch_id) q = q.eq('batch_id', parsed.data.batch_id);
        await q;
      }
      const { data, error } = await db
        .from('academic_semesters')
        .insert(parsed.data)
        .select('*')
        .single();
      if (error) {
        if (isMissingSemesterTableError(error)) {
          throw new LearningError(503, 'Apply the academic_semesters database migration first.');
        }
        if (error.code === '23505') {
          throw new LearningError(409, 'A semester with that name, academic year, and batch already exists.');
        }
        throw new LearningError(400, 'Semester could not be created. Check the fields and retry.');
      }
      if (data.is_current && data.batch_id && data.status === 'published') {
        await db.from('batches').update({ current_semester_id: data.id }).eq('id', data.batch_id);
      }
      invalidateLearningMetadata('semesters');
      await audit(db, actor, 'create', 'semesters', String(data.id));
      return json({ semester: data }, 201);
    }

    if (action === 'update') {
      const id = String(input.id ?? '').trim();
      if (!isUuid(id)) throw new LearningError(400, 'Choose a valid semester.');
      const parsed = validateSemesterPayload(input, false);
      if (!parsed.ok || !parsed.data || !Object.keys(parsed.data).length) {
        throw new LearningError(400, parsed.error || 'Provide at least one field to update.');
      }
      if (parsed.data.batch_id) {
        const { data: batchRow } = await db
          .from('batches')
          .select('id, name')
          .eq('id', parsed.data.batch_id)
          .maybeSingle();
        if (!batchRow) throw new LearningError(400, 'Selected batch does not exist.');
        parsed.data.batch_label = batchRow.name;
      }
      if (parsed.data.is_current === true) {
        let q = db.from('academic_semesters').update({ is_current: false }).neq('id', id).eq('is_current', true);
        if (parsed.data.batch_id) q = q.eq('batch_id', parsed.data.batch_id);
        await q;
      }
      const { data, error } = await db
        .from('academic_semesters')
        .update(parsed.data)
        .eq('id', id)
        .select('*')
        .single();
      if (error || !data) {
        if (error?.code === '23505') {
          throw new LearningError(409, 'A semester with that name, academic year, and batch already exists.');
        }
        throw new LearningError(400, 'Semester could not be updated.');
      }
      if (data.is_current && data.batch_id && data.status === 'published') {
        await db.from('batches').update({ current_semester_id: data.id }).eq('id', data.batch_id);
      }
      invalidateLearningMetadata('semesters');
      await audit(db, actor, 'update', 'semesters', id);
      return json({ semester: data });
    }

    if (action === 'status') {
      const id = String(input.id ?? '').trim();
      const status = String(input.status ?? '').trim();
      if (!isUuid(id)) throw new LearningError(400, 'Choose a valid semester.');
      if (!['draft', 'published', 'archived'].includes(status)) {
        throw new LearningError(400, 'Status must be draft, published, or archived.');
      }
      const patch: Record<string, unknown> = { status };
      if (status === 'archived') patch.is_current = false;
      const { data, error } = await db
        .from('academic_semesters')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();
      if (error || !data) throw new LearningError(404, 'Semester was not found.');
      invalidateLearningMetadata('semesters');
      await audit(db, actor, `status:${status}`, 'semesters', id);
      return json({ semester: data });
    }

    if (action === 'activate_latest') {
      const semesterId = String(input.semester_id ?? input.id ?? '').trim();
      if (!isUuid(semesterId)) throw new LearningError(400, 'Choose a valid semester to activate.');
      const { data: sem } = await db
        .from('academic_semesters')
        .select('id, name, semester_number, status, batch_id')
        .eq('id', semesterId)
        .eq('status', 'published')
        .maybeSingle();
      if (!sem) throw new LearningError(400, 'Publish the semester before making it the current active semester.');

      let effectiveFrom: string | null = null;
      if (typeof input.effective_from === 'string' && input.effective_from.trim()) {
        const ms = Date.parse(input.effective_from.trim());
        if (!Number.isFinite(ms)) {
          throw new LearningError(400, 'Invalid scheduled activation date/time.');
        }
        effectiveFrom = new Date(ms).toISOString();
      }

      // Determine target batch
      let targetBatchId: string | null = sem.batch_id ? String(sem.batch_id) : null;
      if (!targetBatchId) {
        const { data: defaultBatch } = await db
          .from('batches')
          .select('id')
          .eq('status', 'active')
          .order('sort_order', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (defaultBatch?.id) {
          targetBatchId = String(defaultBatch.id);
          await db.from('academic_semesters').update({ batch_id: targetBatchId }).eq('id', sem.id);
        }
      }

      const noticeMessage = `Sem ${sem.semester_number ?? ''} is live, I've moved you. You can switch back in Profile.`;
      let rolloutResult: unknown = { scheduled: true, effective_from: effectiveFrom };
      let rolloutSeq = 1;

      if (targetBatchId) {
        const { data: curSched } = await db
          .from('batch_semester_rollouts')
          .select('rollout_seq')
          .eq('batch_id', targetBatchId)
          .maybeSingle();
        rolloutSeq = Number(curSched?.rollout_seq ?? 0) + 1;

        const { error: schedErr } = await db.from('batch_semester_rollouts').upsert(
          {
            batch_id: targetBatchId,
            target_semester_id: sem.id,
            effective_from: effectiveFrom,
            rollout_seq: rolloutSeq,
            rollout_message: noticeMessage,
            updated_by: actor,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'batch_id' },
        );
        if (schedErr) throw new LearningError(503, 'Could not save batch semester rollout schedule.');

        if (!effectiveFrom || Date.parse(effectiveFrom) <= Date.now()) {
          const { data: rpcRes, error: rpcErr } = await db.rpc('apply_batch_semester_rollout', {
            p_batch_id: targetBatchId,
          });
          if (rpcErr) throw new LearningError(500, 'Could not move batch students atomically.');
          rolloutResult = rpcRes;
        }
      } else {
        const { data: currentCfg } = await db
          .from('app_semester_settings')
          .select('rollout_seq')
          .eq('singleton', true)
          .maybeSingle();
        rolloutSeq = Number(currentCfg?.rollout_seq ?? 0) + 1;

        const { error: cfgErr } = await db.from('app_semester_settings').upsert(
          {
            singleton: true,
            latest_semester_id: sem.id,
            effective_from: effectiveFrom,
            rollout_seq: rolloutSeq,
            rollout_message: noticeMessage,
            updated_by: actor,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'singleton' },
        );
        if (cfgErr) throw new LearningError(503, 'Could not store current semester schedule.');

        if (!effectiveFrom || Date.parse(effectiveFrom) <= Date.now()) {
          const { data: rpcRes, error: rpcErr } = await db.rpc('apply_latest_semester_rollout');
          if (rpcErr) throw new LearningError(500, 'Could not move students atomically.');
          rolloutResult = rpcRes;
        }
      }

      invalidateLearningMetadata('semesters');
      await audit(db, actor, 'activate_latest', 'batches', targetBatchId || sem.id);
      return json({ ok: true, rolloutResult, rolloutSeq, batchId: targetBatchId });
    }

    if (action === 'assign') {
      const semesterId = String(input.semester_id ?? '').trim();
      if (!isUuid(semesterId)) throw new LearningError(400, 'Choose a valid semester.');
      const parsed = validateSubjectAssignments(input.subject_ids);
      if (!parsed.ok || !parsed.items) {
        throw new LearningError(400, parsed.error || 'Invalid subject assignment list.');
      }
      const { data: semester, error: semError } = await db
        .from('academic_semesters')
        .select('id,semester_number')
        .eq('id', semesterId)
        .maybeSingle();
      if (semError || !semester) throw new LearningError(404, 'Semester was not found.');

      if (parsed.items.length > 0) {
        const ids = parsed.items.map((item) => item.subject_id);
        const { data: validSubjects, error: subError } = await db
          .from('subjects')
          .select('id')
          .in('id', ids);
        if (subError || (validSubjects?.length ?? 0) !== ids.length) {
          throw new LearningError(400, 'One or more selected subjects do not exist.');
        }
      }

      const { error: deleteError } = await db
        .from('semester_subjects')
        .delete()
        .eq('semester_id', semesterId);
      if (deleteError) throw new LearningError(503, 'Subject assignments could not be updated.');

      if (parsed.items.length > 0) {
        const rows = parsed.items.map((item) => ({
          semester_id: semesterId,
          subject_id: item.subject_id,
          sort_order: item.sort_order,
        }));
        const { error: insertError } = await db.from('semester_subjects').insert(rows);
        if (insertError) throw new LearningError(503, 'Subject assignments could not be saved.');
      }

      invalidateLearningMetadata('semesters');
      await audit(db, actor, 'assign-subjects', 'semesters', semesterId);
      return json({
        semester_id: semesterId,
        assignments: parsed.items.map((item) => ({ semester_id: semesterId, ...item })),
      });
    }

    if (action === 'delete') {
      const id = String(input.id ?? '').trim();
      if (!isUuid(id)) throw new LearningError(400, 'Choose a valid semester.');
      if (input.confirmed !== true) {
        throw new LearningError(400, 'Confirm permanent deletion before removing this semester.');
      }
      const { error: assignErr } = await db
        .from('semester_subjects')
        .delete()
        .eq('semester_id', id);
      if (assignErr) throw new LearningError(503, 'Semester subject links could not be cleared.');
      const { data, error } = await db
        .from('academic_semesters')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();
      if (error || !data) throw new LearningError(404, 'Semester was not found.');
      invalidateLearningMetadata('semesters');
      await audit(db, actor, 'delete', 'semesters', id);
      return json({ success: true });
    }

    throw new LearningError(400, 'Unknown semester management action.');
  } catch (error) {
    return failure(error);
  }
}
