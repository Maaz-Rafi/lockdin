import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isUuid, sortSemesters } from './semesters.mjs';

export interface BatchRecord {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'archived';
  current_semester_id: string | null;
  sort_order: number;
}

export interface EffectiveSemesterResult {
  batchId: string | null;
  batchName: string | null;
  semesterId: string | null;
  semesterNumber: number;
  semesterName: string;
  semester: Record<string, unknown> | null;
  publishedSemesters: Array<Record<string, unknown>>;
  allowedSubjectIds: Set<string>;
  isViewingOverride: boolean;
  pendingNotice: {
    rolloutSeq: number;
    semesterId: string | null;
    message: string;
  } | null;
}

/**
 * Resolves the authoritative student batch from profiles.batch_id (with safe fallback to
 * single active batch or current_semester's batch_id). Never synthesizes fake batches.
 */
export async function getStudentBatch(
  db: SupabaseClient,
  profile: {
    id: string;
    batch_id?: string | null;
    current_semester_id?: string | null;
    academic_semester_id?: string | null;
  },
): Promise<BatchRecord | null> {
  try {
    const { data: batches, error } = await db
      .from('batches')
      .select('id, name, slug, status, current_semester_id, sort_order')
      .eq('status', 'active')
      .order('sort_order', { ascending: true });
    if (error || !batches || batches.length === 0) return null;

    const directId = profile.batch_id ?? null;
    if (directId) {
      const hit = batches.find((b) => b.id === directId);
      if (hit) return hit as BatchRecord;
    }

    // Check fresh profile row + semester relation
    const { data: freshProfile } = await db
      .from('profiles')
      .select('batch_id, current_semester_id, academic_semester_id')
      .eq('id', profile.id)
      .maybeSingle();

    if (freshProfile?.batch_id) {
      const hit = batches.find((b) => b.id === freshProfile.batch_id);
      if (hit) return hit as BatchRecord;
    }

    const semHint = freshProfile?.current_semester_id || freshProfile?.academic_semester_id;
    if (semHint) {
      const { data: semRow } = await db
        .from('academic_semesters')
        .select('batch_id')
        .eq('id', semHint)
        .maybeSingle();
      if (semRow?.batch_id) {
        const hit = batches.find((b) => b.id === semRow.batch_id);
        if (hit) return hit as BatchRecord;
      }
    }

    if (batches.length === 1) {
      return batches[0] as BatchRecord;
    }
    return null;
  } catch {
    return null;
  }
}

async function tickScheduledRollouts(db: SupabaseClient) {
  try {
    await db.rpc('tick_batch_semester_rollouts');
  } catch {
    // Fallback to legacy singleton rollout if batch migration isn't present yet
    try {
      const { data: cfg } = await db
        .from('app_semester_settings')
        .select('latest_semester_id, effective_from, rollout_seq, applied_rollout_seq')
        .eq('singleton', true)
        .maybeSingle();
      if (
        cfg &&
        cfg.latest_semester_id &&
        Number(cfg.applied_rollout_seq ?? 0) < Number(cfg.rollout_seq ?? 0) &&
        (!cfg.effective_from || Date.parse(String(cfg.effective_from)) <= Date.now())
      ) {
        await db.rpc('apply_latest_semester_rollout');
      }
    } catch {
      // Non-blocking in unit test mocks
    }
  }
}

/**
 * Computes allowed subject IDs for a target semester strictly using semester_subjects links.
 * Never falls back to subjects linked to other semesters/batches or unlinked subjects once links exist.
 */
function computeAllowedSubjects(
  resolvedId: string | null,
  resolvedNumber: number,
  linkRows: Array<{ semester_id: string; subject_id: string }>,
  subRows: Array<{ id: string; semester: number }>,
  viewingAllInSemesters?: Set<string>,
): Set<string> {
  const allowed = new Set<string>();

  if (viewingAllInSemesters && viewingAllInSemesters.size > 0) {
    if (linkRows.length > 0) {
      for (const l of linkRows) {
        if (viewingAllInSemesters.has(String(l.semester_id))) {
          allowed.add(String(l.subject_id));
        }
      }
      return allowed;
    }
    for (const s of subRows) allowed.add(String(s.id));
    return allowed;
  }

  if (resolvedId) {
    if (linkRows.length > 0) {
      for (const l of linkRows) {
        if (String(l.semester_id) === resolvedId) {
          allowed.add(String(l.subject_id));
        }
      }
      return allowed;
    }
    // Pre-semester-links legacy fallback only when NO semester_subjects exist at all
    for (const s of subRows) {
      if (Number(s.semester) === resolvedNumber) {
        allowed.add(String(s.id));
      }
    }
    return allowed;
  }

  for (const s of subRows) {
    if (Number(s.semester) === resolvedNumber) {
      allowed.add(String(s.id));
    }
  }
  return allowed;
}

/**
 * Resolves "My Semester" (the student's authoritative saved semester within their batch).
 */
export async function getMySemester(
  db: SupabaseClient,
  profile: {
    id: string;
    semester: number;
    batch_id?: string | null;
    current_semester_id?: string | null;
    academic_semester_id?: string | null;
  },
): Promise<EffectiveSemesterResult> {
  await tickScheduledRollouts(db);

  const [batch, semRes, linksRes, subjectsRes, freshProfileRes, noticeRes] = await Promise.all([
    getStudentBatch(db, profile),
    db.from('academic_semesters').select('*').eq('status', 'published'),
    db.from('semester_subjects').select('semester_id, subject_id'),
    db.from('subjects').select('id, semester, status').eq('status', 'published'),
    db
      .from('profiles')
      .select('semester, batch_id, current_semester_id, academic_semester_id')
      .eq('id', profile.id)
      .maybeSingle(),
    db
      .from('student_semester_notices')
      .select('rollout_seq, semester_id, message, dismissed_at')
      .eq('user_id', profile.id)
      .is('dismissed_at', null)
      .order('rollout_seq', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const allPublished = sortSemesters((semRes.data ?? []) as Array<Record<string, unknown>>);
  const batchPublishedSemesters = batch
    ? allPublished.filter(
        (s) =>
          s.batch_id === batch.id ||
          (!s.batch_id &&
            (!String(s.batch_label || '').trim() ||
              String(s.batch_label).trim().toLowerCase() === batch.name.trim().toLowerCase())),
      )
    : allPublished;

  const currentIdPref =
    freshProfileRes.data?.current_semester_id ||
    profile.current_semester_id ||
    freshProfileRes.data?.academic_semester_id ||
    profile.academic_semester_id ||
    null;

  const fallbackSemNumber = Number(freshProfileRes.data?.semester || profile.semester || 1);

  const resolvedSemester =
    (currentIdPref ? batchPublishedSemesters.find((s) => s.id === currentIdPref) : null) ??
    (batch?.current_semester_id
      ? batchPublishedSemesters.find((s) => s.id === batch.current_semester_id)
      : null) ??
    batchPublishedSemesters.find((s) => Boolean(s.is_current)) ??
    batchPublishedSemesters.find((s) => Number(s.semester_number) === fallbackSemNumber) ??
    batchPublishedSemesters[0] ??
    null;

  const resolvedId = resolvedSemester ? String(resolvedSemester.id) : null;
  const resolvedNumber = resolvedSemester
    ? Number(resolvedSemester.semester_number || fallbackSemNumber)
    : fallbackSemNumber;

  const linkRows = (linksRes.data ?? []) as Array<{ semester_id: string; subject_id: string }>;
  const subRows = (subjectsRes.data ?? []) as Array<{ id: string; semester: number }>;
  const allowedSubjectIds = computeAllowedSubjects(resolvedId, resolvedNumber, linkRows, subRows);

  const notice = noticeRes.data
    ? {
        rolloutSeq: Number(noticeRes.data.rollout_seq),
        semesterId: noticeRes.data.semester_id ? String(noticeRes.data.semester_id) : null,
        message: String(noticeRes.data.message),
      }
    : null;

  return {
    batchId: batch?.id ?? null,
    batchName: batch?.name ?? (resolvedSemester?.batch_label ? String(resolvedSemester.batch_label) : null),
    semesterId: resolvedId,
    semesterNumber: resolvedNumber,
    semesterName: resolvedSemester ? String(resolvedSemester.name) : `Semester ${resolvedNumber}`,
    semester: resolvedSemester,
    publishedSemesters: batchPublishedSemesters,
    allowedSubjectIds,
    isViewingOverride: false,
    pendingNotice: notice,
  };
}

/**
 * Resolves a temporary page-level Viewing filter without altering the student's My Semester profile.
 * Accepts 'all' (within student's batch) or a published semesterId / 'sem:<id>' within student's batch.
 */
export async function getViewingSemester(
  db: SupabaseClient,
  profile: {
    id: string;
    semester: number;
    batch_id?: string | null;
    current_semester_id?: string | null;
    academic_semester_id?: string | null;
  },
  requestedViewingParam?: string | null,
): Promise<EffectiveSemesterResult> {
  const mine = await getMySemester(db, profile);
  const clean = typeof requestedViewingParam === 'string' ? requestedViewingParam.trim() : '';
  if (!clean) return mine;

  const [linksRes, subjectsRes] = await Promise.all([
    db.from('semester_subjects').select('semester_id, subject_id'),
    db.from('subjects').select('id, semester, status').eq('status', 'published'),
  ]);
  const linkRows = (linksRes.data ?? []) as Array<{ semester_id: string; subject_id: string }>;
  const subRows = (subjectsRes.data ?? []) as Array<{ id: string; semester: number }>;

  if (clean === 'all') {
    const batchSemIds = new Set(mine.publishedSemesters.map((s) => String(s.id)));
    return {
      ...mine,
      semesterId: null,
      semesterName: mine.batchName ? `All semesters (${mine.batchName})` : 'All semesters',
      semester: null,
      isViewingOverride: true,
      allowedSubjectIds: computeAllowedSubjects(null, mine.semesterNumber, linkRows, subRows, batchSemIds),
    };
  }

  const targetSemId = clean.startsWith('sem:') ? clean.slice(4) : clean;
  if (!isUuid(targetSemId)) return mine;
  const targetSem = mine.publishedSemesters.find((s) => String(s.id) === targetSemId);
  if (!targetSem) return mine; // Fails closed against cross-batch / draft / archived semesters

  const targetNum = Number(targetSem.semester_number || mine.semesterNumber);
  return {
    ...mine,
    semesterId: String(targetSem.id),
    semesterNumber: targetNum,
    semesterName: String(targetSem.name),
    semester: targetSem,
    isViewingOverride: String(targetSem.id) !== mine.semesterId,
    allowedSubjectIds: computeAllowedSubjects(String(targetSem.id), targetNum, linkRows, subRows),
  };
}

/**
 * Authoritative compatibility wrapper used across Guide & Learning modules.
 */
export async function getEffectiveStudentSemester(
  db: SupabaseClient,
  profile: {
    id: string;
    semester: number;
    batch_id?: string | null;
    current_semester_id?: string | null;
    academic_semester_id?: string | null;
  },
): Promise<EffectiveSemesterResult> {
  return getMySemester(db, profile);
}

/**
 * Resolves the admin working batch + semester (defaulting to newest active batch's current semester).
 */
export async function getAdminWorkingSemester(
  db: SupabaseClient,
  preferredBatchId?: string | null,
  preferredSemesterId?: string | null,
) {
  const [batchesRes, semestersRes] = await Promise.all([
    db.from('batches').select('*').eq('status', 'active').order('sort_order', { ascending: true }),
    db.from('academic_semesters').select('*'),
  ]);
  const batches = (batchesRes.data ?? []) as BatchRecord[];
  const semesters = sortSemesters((semestersRes.data ?? []) as Array<Record<string, unknown>>);

  const activeBatch =
    (preferredBatchId ? batches.find((b) => b.id === preferredBatchId) : null) ??
    batches[batches.length - 1] ??
    batches[0] ??
    null;

  const batchSemesters = activeBatch
    ? semesters.filter((s) => s.batch_id === activeBatch.id || !s.batch_id)
    : semesters;

  const activeSemester =
    (preferredSemesterId ? batchSemesters.find((s) => String(s.id) === preferredSemesterId) : null) ??
    (activeBatch?.current_semester_id
      ? batchSemesters.find((s) => String(s.id) === activeBatch.current_semester_id)
      : null) ??
    batchSemesters.find((s) => Boolean(s.is_current) && s.status === 'published') ??
    batchSemesters.find((s) => s.status === 'published') ??
    batchSemesters[0] ??
    null;

  return { batch: activeBatch, semester: activeSemester, batches, semesters };
}

/**
 * Resolves a resource's owning semester(s) and batch(es) via its subject -> semester_subjects chain.
 */
export async function resolveResourceSemester(db: SupabaseClient, resourceId: string) {
  const { data: res } = await db
    .from('resources')
    .select('id, subject_id, subjects(id, name, code, semester)')
    .eq('id', resourceId)
    .maybeSingle();
  if (!res) return null;

  const { data: links } = await db
    .from('semester_subjects')
    .select('semester_id, academic_semesters(id, name, semester_number, batch_id, status)')
    .eq('subject_id', res.subject_id);

  return {
    resourceId: res.id,
    subjectId: res.subject_id,
    semesters: (links ?? []).map((l) => l.academic_semesters).filter(Boolean),
  };
}

/**
 * Validates and persists a student's My Semester change (server-privileged after auth & batch check).
 */
export async function updateStudentMySemester(
  db: SupabaseClient,
  profile: { id: string; semester: number; batch_id?: string | null; current_semester_id?: string | null },
  semesterId: string,
) {
  const cleanId = semesterId.trim();
  if (!isUuid(cleanId)) {
    throw new Error('Select a valid published semester.');
  }
  const batch = await getStudentBatch(db, profile);
  const { data: semRow, error: semErr } = await db
    .from('academic_semesters')
    .select('id, name, semester_number, status, batch_id')
    .eq('id', cleanId)
    .maybeSingle();

  if (semErr || !semRow || semRow.status !== 'published') {
    throw new Error('Only published semesters can be selected.');
  }
  if (batch && semRow.batch_id && semRow.batch_id !== batch.id) {
    throw new Error('You can only switch between published semesters in your own batch.');
  }

  const updatePayload: Record<string, unknown> = {
    current_semester_id: semRow.id,
    academic_semester_id: semRow.id,
    semester: Number(semRow.semester_number) || profile.semester,
  };
  if (batch?.id) updatePayload.batch_id = batch.id;

  const { data: updated, error: upErr } = await db
    .from('profiles')
    .update(updatePayload)
    .eq('id', profile.id)
    .select('*')
    .single();
  if (upErr || !updated) {
    throw new Error('Semester preference could not be saved.');
  }
  return { profile: updated, semester: semRow };
}

/**
 * Checks whether a deep-linked subject belongs to a different published semester than
 * the student's current effective semester, returning an explicit prompt rather than leaking.
 */
export async function checkCrossSemesterDeepLink(
  db: SupabaseClient,
  effective: EffectiveSemesterResult,
  subjectId: string,
) {
  if (effective.allowedSubjectIds.has(subjectId)) {
    return { allowed: true as const };
  }

  const [{ data: sub }, { data: links }] = await Promise.all([
    db.from('subjects').select('id, name, semester').eq('id', subjectId).maybeSingle(),
    db.from('semester_subjects').select('semester_id').eq('subject_id', subjectId),
  ]);

  const linkSemIds = new Set((links ?? []).map((l) => String(l.semester_id)));
  const matchedSem =
    effective.publishedSemesters.find((s) => linkSemIds.has(String(s.id))) ??
    effective.publishedSemesters.find((s) => Number(s.semester_number) === Number(sub?.semester));

  const label = matchedSem ? String(matchedSem.name) : `Sem ${sub?.semester || 'other'}`;

  return {
    allowed: false as const,
    canSwitchInBatch: Boolean(matchedSem),
    targetSemesterId: matchedSem ? String(matchedSem.id) : null,
    targetSemesterNumber: matchedSem ? Number(matchedSem.semester_number) : Number(sub?.semester || 1),
    targetSemesterName: label,
    prompt: `This is from ${label} — switch to view?`,
  };
}
