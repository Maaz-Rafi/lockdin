import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { logActivity } from '@/lib/learning/activity-log';
import { readApprovedSubjectGraph } from './topic-graph';
import { buildDescriptiveDaySchedule, buildRoadmapPlan, replanRoadmap } from './planner.mjs';
import { istDateKey } from './entitlements.mjs';

export async function readNearestExamForSubject(
  db: SupabaseClient,
  semester: number,
  subjectId?: string | null,
) {
  const todayKey = istDateKey();
  // The same semester number exists in every batch, so the subject says which semester is meant.
  const { data: links } = subjectId
    ? await db.from('semester_subjects').select('semester_id').eq('subject_id', subjectId)
    : { data: null };
  const semesterIds = new Set((links ?? []).map((l) => String(l.semester_id)));
  const { data } = await db
    .from('exam_events')
    .select('id, name, semester, semester_id, exam_type, start_date, start_time, end_date, featured, active, status')
    .eq('status', 'published')
    .eq('active', true)
    .gte('start_date', todayKey)
    .order('start_date', { ascending: true })
    .limit(100);

  const list = data ?? [];
  const semMatches = list.filter((e) =>
    e.semester_id && semesterIds.size ? semesterIds.has(String(e.semester_id)) : e.semester === semester,
  );
  if (subjectId) {
    const featured = semMatches.find((e) => e.featured);
    if (featured) return featured;
  }
  return semMatches.find((e) => e.featured) ?? semMatches[0] ?? null;
}

export async function ensureOrReadStudentPlan(
  db: SupabaseClient,
  studentId: string,
  subjectId: string,
  semester: number,
  availableHoursPerDay = 2.0,
) {
  const [graph, examEvent, existingPlanRes] = await Promise.all([
    readApprovedSubjectGraph(db, subjectId, studentId),
    readNearestExamForSubject(db, semester, subjectId),
    db
      .from('study_plans')
      .select('id, user_id, subject_id, exam_id, target_exam_at, available_hours_per_day, status, version, replan_reason, generated_at, last_replanned_at')
      .eq('user_id', studentId)
      .eq('subject_id', subjectId)
      .maybeSingle(),
  ]);

  if (graph.topics.length === 0) {
    return { plan: null, items: [], graph, examEvent };
  }

  let plan = existingPlanRes.data as {
    id: string;
    subject_id: string;
    available_hours_per_day: number;
    version: number;
    target_exam_at: string | null;
    replan_reason: string;
  } | null;

  if (!plan) {
    const built = buildRoadmapPlan({
      subjectId,
      topics: graph.topics,
      prerequisites: graph.prerequisites,
      resourcesByTopic: graph.resourcesByTopic,
      masteryByTopic: graph.masteryByTopic,
      completedTopicIds: graph.completedTopicIds,
      examEvent,
      availableHoursPerDay,
    });

    const { data: created, error: createErr } = await db
      .from('study_plans')
      .insert({
        user_id: studentId,
        subject_id: subjectId,
        exam_id: built.examId,
        target_exam_at: built.targetExamAt,
        available_hours_per_day: availableHoursPerDay,
        status: 'active',
        version: 1,
        replan_reason: 'initial_plan',
      })
      .select('*')
      .single();

    if (createErr || !created) {
      throw new LearningError(503, 'Study plan could not be created.');
    }
    plan = created;

    if (built.items.length > 0) {
      await db.from('plan_items').insert(
        built.items.map((item) => ({
          ...item,
          study_plan_id: created.id,
          user_id: studentId,
        })),
      );
    }
  }

  const { data: itemRows } = await db
    .from('plan_items')
    .select('id, study_plan_id, topic_id, mission_type, title, scheduled_date, estimated_minutes, status, display_order, resource_id, page_start, page_end, completed_at')
    .eq('study_plan_id', plan!.id)
    .order('scheduled_date', { ascending: true })
    .order('display_order', { ascending: true });

  const items = itemRows ?? [];
  const descriptiveSchedule = buildDescriptiveDaySchedule(items, examEvent, {
    replanReason: plan?.replan_reason || 'initial_plan',
  });

  return { plan, items, descriptiveSchedule, graph, examEvent };
}

export async function runStudentReplan(
  db: SupabaseClient,
  studentId: string,
  subjectId: string,
  semester: number,
  options: { force?: boolean; availableHoursPerDay?: number } = {},
) {
  const state = await ensureOrReadStudentPlan(
    db,
    studentId,
    subjectId,
    semester,
    options.availableHoursPerDay ?? 2.0,
  );
  if (!state.plan) return { changed: false, reason: 'no_approved_topics', plan: null, items: [] };

  const replanned = replanRoadmap({
    existingPlan: {
      ...state.plan,
      available_hours_per_day: options.availableHoursPerDay ?? state.plan.available_hours_per_day,
    },
    existingItems: state.items,
    topics: state.graph.topics,
    prerequisites: state.graph.prerequisites,
    resourcesByTopic: state.graph.resourcesByTopic,
    masteryByTopic: state.graph.masteryByTopic,
    completedTopicIds: state.graph.completedTopicIds,
    examEvent: state.examEvent,
    force: Boolean(options.force),
  });

  if (!replanned.changed) {
    return { changed: false, reason: replanned.reason, plan: state.plan, items: state.items };
  }

  // Preserve completed items; replace only unfinished items cleanly
  await db
    .from('plan_items')
    .delete()
    .eq('study_plan_id', state.plan.id)
    .neq('status', 'completed');

  if (replanned.items.length > 0) {
    await db.from('plan_items').insert(
      replanned.items.map((item) => ({
        ...item,
        study_plan_id: state.plan!.id,
        user_id: studentId,
      })),
    );
  }

  const { data: updatedPlan } = await db
    .from('study_plans')
    .update({
      version: replanned.version,
      replan_reason: replanned.reason,
      target_exam_at: replanned.targetExamAt ?? state.plan.target_exam_at,
      available_hours_per_day: options.availableHoursPerDay ?? state.plan.available_hours_per_day,
      last_replanned_at: new Date().toISOString(),
    })
    .eq('id', state.plan.id)
    .select('*')
    .single();

  const { data: refreshedItems } = await db
    .from('plan_items')
    .select('id, study_plan_id, topic_id, mission_type, title, scheduled_date, estimated_minutes, status, display_order, resource_id, page_start, page_end, completed_at')
    .eq('study_plan_id', state.plan.id)
    .order('scheduled_date', { ascending: true })
    .order('display_order', { ascending: true });

  await logActivity(db, {
    userId: studentId,
    feature: 'guide_mode',
    action: 'roadmap:replan',
    status: 'completed',
    summary: `Replanned study roadmap (${replanned.reason})`,
    metadata: { subjectId },
  });

  return {
    changed: true,
    reason: replanned.reason,
    plan: updatedPlan ?? state.plan,
    items: refreshedItems ?? [],
  };
}

export async function completeStudentMission(
  db: SupabaseClient,
  studentId: string,
  missionId: string,
) {
  const { data: mission, error: readErr } = await db
    .from('plan_items')
    .select('id, study_plan_id, user_id, topic_id, mission_type, title, status, completed_at')
    .eq('id', missionId)
    .maybeSingle();

  if (readErr || !mission) throw new LearningError(404, 'Mission not found.');
  if (mission.user_id !== studentId) throw new LearningError(403, 'You can only complete your own missions.');

  // Atomic check-and-update prevents double completion & double XP on retry
  if (mission.status === 'completed') {
    return { mission, alreadyCompleted: true, xpAwarded: 0 };
  }

  const nowIso = new Date().toISOString();
  const { data: updated, error: updateErr } = await db
    .from('plan_items')
    .update({ status: 'completed', completed_at: nowIso })
    .eq('id', missionId)
    .eq('user_id', studentId)
    .neq('status', 'completed')
    .select('*')
    .maybeSingle();

  if (updateErr) throw new LearningError(503, 'Could not save mission completion.');
  if (!updated) {
    return { mission, alreadyCompleted: true, xpAwarded: 0 };
  }

  // Record real mission progress; only checkpoints count as full topic assessment completion
  if (mission.mission_type === 'checkpoint') {
    await db
      .from('student_topic_progress')
      .upsert(
        { student_id: studentId, topic_id: mission.topic_id, completed: true, updated_at: nowIso },
        { onConflict: 'student_id,topic_id' },
      );
  }

  const { data: curMastery } = await db
    .from('topic_mastery')
    .select('mastery_score')
    .eq('user_id', studentId)
    .eq('topic_id', mission.topic_id)
    .maybeSingle();

  const bump = mission.mission_type === 'checkpoint' ? 35 : mission.mission_type === 'practice' ? 30 : 25;
  const nextScore = Math.min(100, Number(curMastery?.mastery_score ?? 0) + bump);
  const nextLevel = nextScore >= 75 ? 'strong' : nextScore > 0 ? 'shaky' : 'untouched';

  await db.from('topic_mastery').upsert(
    {
      user_id: studentId,
      topic_id: mission.topic_id,
      mastery_score: nextScore,
      mastery_level: nextLevel,
      confidence: Number((nextScore / 100).toFixed(3)),
      last_assessed_at: nowIso,
      evidence_metadata: { source: 'mission_complete', missionId, missionType: mission.mission_type },
      updated_at: nowIso,
    },
    { onConflict: 'user_id,topic_id' },
  );

  let xpAwarded = 0;
  const { error: xpErr } = await db.from('student_xp_awards').insert({
    kind: 'mission',
    source_id: missionId,
    student_id: studentId,
    points: 10,
  });
  if (!xpErr) xpAwarded = 10;

  await logActivity(db, {
    userId: studentId,
    feature: 'guide_mode',
    action: 'mission:complete',
    status: 'completed',
    summary: `Completed ${mission.mission_type} mission: ${String(mission.title).slice(0, 75)}`,
    correlationId: `mission-complete:${studentId}:${missionId}`,
    metadata: { missionId, topicId: mission.topic_id },
  });

  return { mission: updated, alreadyCompleted: false, xpAwarded, masteryScore: nextScore, masteryLevel: nextLevel };
}
