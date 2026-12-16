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
    const [semestersRes, linksRes, subjectsRes, chaptersRes, resourcesRes] = await Promise.all([
      db.from('academic_semesters').select('*').limit(500),
      db.from('semester_subjects').select('semester_id,subject_id,sort_order,created_at').limit(5000),
      db.from('subjects').select('id,name,code,slug,semester,description,status,sort_order').limit(5000),
      db.from('units').select('id,subject_id,status').limit(5000),
      db.from('resources').select('id,subject_id,status').limit(5000),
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
        semesters: [],
        assignments: [],
        subjects,
        statsBySubject,
      });
    }

    if (semestersRes.error || linksRes.error) {
      throw new LearningError(503, 'Semesters could not be loaded.');
    }

    const semesters = sortSemesters(semestersRes.data ?? []);
    const assignments = [...(linksRes.data ?? [])].sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
    return json({
      migrationRequired: false,
      semesters,
      assignments,
      subjects,
      statsBySubject,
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

    if (action === 'create') {
      const parsed = validateSemesterPayload(input, true);
      if (!parsed.ok || !parsed.data) {
        throw new LearningError(400, parsed.error || 'Invalid semester details.');
      }
      if (parsed.data.is_current) {
        const clear = await db.from('academic_semesters').update({ is_current: false }).eq('is_current', true);
        if (clear.error && isMissingSemesterTableError(clear.error)) {
          throw new LearningError(503, 'Apply the academic_semesters database migration first.');
        }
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
      if (parsed.data.is_current === true) {
        await db.from('academic_semesters').update({ is_current: false }).neq('id', id).eq('is_current', true);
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
      const semesterId = String(input.semester_id ?? '').trim();
      if (!isUuid(semesterId)) throw new LearningError(400, 'Choose a valid semester to activate.');
      const { data: sem } = await db
        .from('academic_semesters')
        .select('id, name, status')
        .eq('id', semesterId)
        .eq('status', 'published')
        .maybeSingle();
      if (!sem) throw new LearningError(400, 'Publish the semester before making it the latest active semester.');

      const effectiveFrom =
        typeof input.effective_from === 'string' && input.effective_from.trim()
          ? new Date(input.effective_from).toISOString()
          : null;
      if (input.effective_from && !effectiveFrom) {
        throw new LearningError(400, 'Invalid scheduled activation date/time.');
      }

      const { data: currentCfg } = await db
        .from('app_semester_settings')
        .select('rollout_seq')
        .eq('singleton', true)
        .maybeSingle();
      const nextSeq = Number(currentCfg?.rollout_seq ?? 0) + 1;
      const customMessage = `${sem.name} is live, I've moved you. You can change if you want from Profile Settings.`;

      const { error: cfgErr } = await db.from('app_semester_settings').upsert(
        {
          singleton: true,
          latest_semester_id: sem.id,
          effective_from: effectiveFrom,
          rollout_seq: nextSeq,
          rollout_message: customMessage,
          updated_by: actor,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'singleton' },
      );
      if (cfgErr) throw new LearningError(503, 'Could not store latest semester schedule.');

      let rolloutResult: unknown = { scheduled: true, effective_from: effectiveFrom };
      if (!effectiveFrom || Date.parse(effectiveFrom) <= Date.now()) {
        const { data: rpcRes, error: rpcErr } = await db.rpc('apply_latest_semester_rollout');
        if (rpcErr) throw new LearningError(500, 'Could not move students atomically.');
        rolloutResult = rpcRes;
      }

      invalidateLearningMetadata('semesters');
      await audit(db, actor, 'activate_latest', 'app_semester_settings', sem.id);
      return json({ ok: true, rolloutResult, rolloutSeq: nextSeq });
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
      if (input.confirmed !== true)
        throw new LearningError(400, 'Confirm permanent deletion before removing this semester.');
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
