import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { audit, LearningError } from '@/lib/learning/server';

export interface SubjectReadinessRow {
  subjectId: string;
  code: string;
  name: string;
  semester: number;
  nearestExamName: string | null;
  nearestExamDate: string | null;
  daysUntilExam: number | null;
  unitsCount: number;
  materialsCount: number;
  topicsCount: number;
  approvedQuestionsCount: number;
  preparedItemsCount: number;
  draftItemsWaiting: number;
  modeStatus: 'Prepared' | 'Live-from-materials';
  missingWarnings: string[];
}

function diffDays(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const d = Math.round(
    (Date.parse(`${dateStr.slice(0, 10)}T00:00:00Z`) - Date.parse(`${todayIst}T00:00:00Z`)) / 86_400_000,
  );
  return Number.isFinite(d) && d >= 0 ? d : null;
}

export async function computeSubjectsReadiness(db: SupabaseClient): Promise<SubjectReadinessRow[]> {
  const todayIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const [subjectsRes, examsRes, unitsRes, resourcesRes, topicsRes, bankRes, contentRes] = await Promise.all([
    db.from('subjects').select('id, code, name, semester, status, sort_order').eq('status', 'published').order('sort_order'),
    db
      .from('exam_events')
      .select('id, name, semester, start_date, featured')
      .eq('status', 'published')
      .eq('active', true)
      .gte('start_date', todayIst)
      .order('start_date', { ascending: true }),
    db.from('units').select('id, subject_id').eq('status', 'published'),
    db.from('resources').select('id, subject_id').eq('status', 'published'),
    db.from('topics').select('id, subject_id, status').in('status', ['approved', 'published']),
    db.from('battle_bank').select('id, subject_id').eq('status', 'approved'),
    db.from('guide_content_items').select('id, subject_id, status'),
  ]);

  const subjects = (subjectsRes.data ?? []) as Array<{ id: string; code: string; name: string; semester: number }>;
  const exams = (examsRes.data ?? []) as Array<{ id: string; name: string; semester: number; start_date: string }>;

  const rows: SubjectReadinessRow[] = subjects.map((sub) => {
    const unitsCount = (unitsRes.data ?? []).filter((u) => u.subject_id === sub.id).length;
    const materialsCount = (resourcesRes.data ?? []).filter((r) => r.subject_id === sub.id).length;
    const topicsCount = (topicsRes.data ?? []).filter((t) => t.subject_id === sub.id).length;
    const approvedQuestionsCount = (bankRes.data ?? []).filter((q) => q.subject_id === sub.id).length;
    const subContent = (contentRes.data ?? []).filter((c) => c.subject_id === sub.id);
    const preparedItemsCount = subContent.filter((c) => c.status === 'approved').length;
    const draftItemsWaiting = subContent.filter((c) => c.status === 'draft').length;

    const matchingExam = exams.find((e) => !e.semester || e.semester === sub.semester) ?? exams[0] ?? null;
    const daysUntilExam = matchingExam ? diffDays(matchingExam.start_date) : null;

    const missingWarnings: string[] = [];
    if (unitsCount === 0) missingWarnings.push('No published syllabus units');
    if (materialsCount === 0) missingWarnings.push('No uploaded study materials');
    if (topicsCount === 0) missingWarnings.push('Using live-material fallback (no official topic graph)');
    if (approvedQuestionsCount < 3) missingWarnings.push('Low approved question bank (< 3)');

    return {
      subjectId: sub.id,
      code: sub.code,
      name: sub.name,
      semester: sub.semester,
      nearestExamName: matchingExam?.name ?? null,
      nearestExamDate: matchingExam?.start_date ?? null,
      daysUntilExam,
      unitsCount,
      materialsCount,
      topicsCount,
      approvedQuestionsCount,
      preparedItemsCount,
      draftItemsWaiting,
      modeStatus: preparedItemsCount > 0 || topicsCount > 0 ? 'Prepared' : 'Live-from-materials',
      missingWarnings,
    };
  });

  // Rank subjects with nearest upcoming exam first, then missing gaps
  return rows.sort((a, b) => {
    const da = a.daysUntilExam ?? 9999;
    const dbDays = b.daysUntilExam ?? 9999;
    if (da !== dbDays) return da - dbDays;
    return b.missingWarnings.length - a.missingWarnings.length;
  });
}

export async function runContentPreparationJob(
  db: SupabaseClient,
  actor: string,
  subjectId: string,
) {
  const { data: job, error: jobErr } = await db
    .from('guide_content_jobs')
    .insert({ subject_id: subjectId, requested_by: actor, status: 'running' })
    .select('*')
    .single();

  if (jobErr || !job) throw new LearningError(500, 'Could not queue preparation job.');

  try {
    const [unitsRes, resourcesRes] = await Promise.all([
      db.from('units').select('id, unit_number, name').eq('subject_id', subjectId).eq('status', 'published').order('unit_number'),
      db
        .from('resources')
        .select('id, title, unit_id, active_version_id')
        .eq('subject_id', subjectId)
        .eq('status', 'published')
        .limit(12),
    ]);

    const units = (unitsRes.data ?? []) as Array<{ id: string; unit_number: number; name: string }>;
    const resources = (resourcesRes.data ?? []) as Array<{
      id: string;
      title: string;
      unit_id: string | null;
      active_version_id: string | null;
    }>;
    const versionIds = resources.map((r) => r.active_version_id).filter((v): v is string => Boolean(v));
    const chunksRes = versionIds.length
      ? await db
          .from('document_chunks')
          .select('resource_id, page_number, content')
          .in('version_id', versionIds)
          .order('page_number', { ascending: true })
          .limit(24)
      : { data: [] };

    const chunks = (chunksRes.data ?? []) as Array<{ resource_id: string; page_number: number; content: string }>;
    const draftsToInsert: Array<Record<string, unknown>> = [];

    for (const unit of units) {
      const unitResources = resources.filter((r) => r.unit_id === unit.id);
      const unitChunk = chunks.find((c) => unitResources.some((r) => r.id === c.resource_id));
      const matchedResource = unitResources.find((r) => r.id === unitChunk?.resource_id) ?? unitResources[0];
      const excerpt = unitChunk?.content?.trim().slice(0, 500) || `Core principles and definitions for ${unit.name}.`;

      draftsToInsert.push({
        subject_id: subjectId,
        unit_id: unit.id,
        item_kind: 'lesson_chunk',
        title: `Ch ${unit.unit_number}: ${unit.name} — Core Intuition`,
        content: excerpt,
        payload: { estimatedMinutes: 15, unitNumber: unit.unit_number },
        source_references: matchedResource
          ? [{ resourceId: matchedResource.id, title: matchedResource.title, pageNumber: unitChunk?.page_number ?? 1 }]
          : [],
        status: 'draft',
      });

      draftsToInsert.push({
        subject_id: subjectId,
        unit_id: unit.id,
        item_kind: 'one_liner',
        title: `One-liner takeaway: ${unit.name}`,
        content: `${unit.name}: Remember the governing definition and test boundary assumptions carefully.`,
        payload: { unitNumber: unit.unit_number },
        source_references: matchedResource
          ? [{ resourceId: matchedResource.id, title: matchedResource.title, pageNumber: unitChunk?.page_number ?? 1 }]
          : [],
        status: 'draft',
      });
    }

    if (draftsToInsert.length > 0) {
      await db.from('guide_content_items').insert(draftsToInsert);
    }

    await db
      .from('guide_content_jobs')
      .update({
        status: 'completed',
        items_generated: draftsToInsert.length,
        completed_at: new Date().toISOString(),
      })
      .eq('id', job.id);

    await audit(db, actor, 'guide:content_prepare', 'guide_content_jobs', job.id);
    return { jobId: job.id, itemsGenerated: draftsToInsert.length };
  } catch (err) {
    await db
      .from('guide_content_jobs')
      .update({
        status: 'failed',
        error_message: err instanceof Error ? err.message : 'Preparation failed',
        completed_at: new Date().toISOString(),
      })
      .eq('id', job.id);
    throw err;
  }
}

export async function reviewContentItem(
  db: SupabaseClient,
  actor: string,
  id: string,
  decision: 'approved' | 'rejected',
  patch?: { title?: string; content?: string },
) {
  const update: Record<string, unknown> = {
    status: decision,
    reviewed_by: actor,
    updated_at: new Date().toISOString(),
    approved_at: decision === 'approved' ? new Date().toISOString() : null,
  };
  if (patch?.title) update.title = patch.title.trim().slice(0, 220);
  if (patch?.content !== undefined) update.content = patch.content;

  const { data, error } = await db
    .from('guide_content_items')
    .update(update)
    .eq('id', id)
    .select('*')
    .single();
  if (error || !data) throw new LearningError(404, 'Prepared content item not found.');

  await audit(db, actor, `guide:content_${decision}`, 'guide_content_items', id);
  return data;
}

export async function readAdminSessionQualitySummary(db: SupabaseClient) {
  const [sessionsRes, settingsRes, feedbackRes] = await Promise.all([
    db.from('guide_sessions').select('id, status, current_stage, expires_at, last_activity_at'),
    db.from('guide_session_settings').select('*').eq('singleton', true).maybeSingle(),
    db
      .from('guide_feedback')
      .select('id, helpful, comment, feature_key, created_at')
      .eq('helpful', false)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const sessions = sessionsRes.data ?? [];
  const totalSessions = sessions.length;
  const activeSessions = sessions.filter((s) => s.status === 'active').length;
  const completedSessions = sessions.filter((s) => s.status === 'completed').length;
  const pausedForDay = sessions.filter((s) => s.status === 'paused_for_day').length;
  const expiredCount = sessions.filter((s) => Date.parse(String(s.expires_at)) <= Date.now()).length;

  return {
    summary: {
      totalSessions,
      activeSessions,
      pausedForDay,
      completedSessions,
      expiredCount,
      completionRate: totalSessions > 0 ? Math.round((completedSessions / totalSessions) * 100) : 0,
    },
    settings: settingsRes.data ?? null,
    flaggedFeedback: feedbackRes.data ?? [],
  };
}
