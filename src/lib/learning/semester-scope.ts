import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sortSemesters } from './semesters.mjs';

export interface EffectiveSemesterResult {
  semesterId: string | null;
  semesterNumber: number;
  semesterName: string;
  semester: Record<string, unknown> | null;
  publishedSemesters: Array<Record<string, unknown>>;
  allowedSubjectIds: Set<string>;
  pendingNotice: {
    rolloutSeq: number;
    semesterId: string | null;
    message: string;
  } | null;
}

/**
 * Authoritative single helper resolving the student's active semester, triggering due scheduled
 * global semester rollouts cleanly, and computing exact allowed subject IDs for server-side filtering.
 */
export async function getEffectiveStudentSemester(
  db: SupabaseClient,
  profile: {
    id: string;
    semester: number;
    current_semester_id?: string | null;
    academic_semester_id?: string | null;
  },
): Promise<EffectiveSemesterResult> {
  // Check & apply scheduled future rollout if effective_from has arrived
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
    // Migration may not be applied in local unit DBs yet
  }

  const [semRes, linksRes, subjectsRes, freshProfileRes, noticeRes] = await Promise.all([
    db.from('academic_semesters').select('*').eq('status', 'published'),
    db.from('semester_subjects').select('semester_id, subject_id'),
    db.from('subjects').select('id, semester, status').eq('status', 'published'),
    db
      .from('profiles')
      .select('semester, current_semester_id, academic_semester_id')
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

  const publishedSemesters = sortSemesters((semRes.data ?? []) as Array<Record<string, unknown>>);
  const currentIdPref =
    freshProfileRes.data?.current_semester_id ||
    profile.current_semester_id ||
    freshProfileRes.data?.academic_semester_id ||
    profile.academic_semester_id ||
    null;

  const fallbackSemNumber = Number(freshProfileRes.data?.semester || profile.semester || 1);

  // Resolve ONLY against published semesters (never allow draft/archived/invalid selection)
  const resolvedSemester =
    publishedSemesters.find((s) => s.id === currentIdPref) ??
    publishedSemesters.find((s) => Boolean(s.is_current)) ??
    publishedSemesters.find((s) => Number(s.semester_number) === fallbackSemNumber) ??
    publishedSemesters[0] ??
    null;

  const resolvedId = resolvedSemester ? String(resolvedSemester.id) : null;
  const resolvedNumber = resolvedSemester
    ? Number(resolvedSemester.semester_number || fallbackSemNumber)
    : fallbackSemNumber;

  const allowedSubjectIds = new Set<string>();
  const linkRows = (linksRes.data ?? []) as Array<{ semester_id: string; subject_id: string }>;
  const subRows = (subjectsRes.data ?? []) as Array<{ id: string; semester: number }>;

  if (resolvedId) {
    for (const l of linkRows) {
      if (l.semester_id === resolvedId) allowedSubjectIds.add(String(l.subject_id));
    }
    // Include legacy subjects with matching semester number that aren't explicitly linked elsewhere
    const linkedAnywhere = new Set(linkRows.map((l) => String(l.subject_id)));
    for (const s of subRows) {
      if (Number(s.semester) === resolvedNumber && (!linkedAnywhere.has(s.id) || allowedSubjectIds.size === 0)) {
        allowedSubjectIds.add(String(s.id));
      }
    }
  } else {
    for (const s of subRows) {
      if (Number(s.semester) === resolvedNumber) {
        allowedSubjectIds.add(String(s.id));
      }
    }
  }

  const notice = noticeRes.data
    ? {
        rolloutSeq: Number(noticeRes.data.rollout_seq),
        semesterId: noticeRes.data.semester_id ? String(noticeRes.data.semester_id) : null,
        message: String(noticeRes.data.message),
      }
    : null;

  return {
    semesterId: resolvedId,
    semesterNumber: resolvedNumber,
    semesterName: resolvedSemester ? String(resolvedSemester.name) : `Semester ${resolvedNumber}`,
    semester: resolvedSemester,
    publishedSemesters,
    allowedSubjectIds,
    pendingNotice: notice,
  };
}

/**
 * Checks whether a deep-linked subject/resource belongs to a different semester than
 * the student's current effective semester, returning an actionable switch prompt instead of leaking content.
 */
export async function checkCrossSemesterDeepLink(
  db: SupabaseClient,
  effective: EffectiveSemesterResult,
  subjectId: string,
) {
  if (effective.allowedSubjectIds.size === 0 || effective.allowedSubjectIds.has(subjectId)) {
    return { allowed: true as const };
  }

  const [{ data: sub }, { data: links }] = await Promise.all([
    db.from('subjects').select('id, name, semester').eq('id', subjectId).maybeSingle(),
    db.from('semester_subjects').select('semester_id').eq('subject_id', subjectId).limit(1),
  ]);

  const targetSemId = links?.[0]?.semester_id ? String(links[0].semester_id) : null;
  const matchedSem =
    (targetSemId ? effective.publishedSemesters.find((s) => s.id === targetSemId) : null) ??
    effective.publishedSemesters.find((s) => Number(s.semester_number) === Number(sub?.semester));

  const label = matchedSem ? String(matchedSem.name) : `Sem ${sub?.semester || 'other'}`;

  return {
    allowed: false as const,
    targetSemesterId: matchedSem ? String(matchedSem.id) : null,
    targetSemesterNumber: matchedSem ? Number(matchedSem.semester_number) : Number(sub?.semester || 1),
    targetSemesterLabel: label,
    prompt: `This is from ${label}. Switch semester to view?`,
  };
}
