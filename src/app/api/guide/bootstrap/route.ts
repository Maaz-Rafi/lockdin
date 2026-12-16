import { failure, json } from '@/lib/learning/server';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { readAllFeatureGates, checkEntitlement } from '@/lib/guide/entitlements-server';
import { readRescueKitWindowState } from '@/lib/guide/content-server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { ensureOrReadStudentPlan, readNearestExamForSubject } from '@/lib/guide/plans-server';
import { normalizePersona } from '@/lib/guide/persona.mjs';
import { istDateKey } from '@/lib/guide/entitlements.mjs';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';

export async function GET(request: Request) {
  try {
    const context = await guideContext();
    if (!context.guideSettings.enabled) {
      return guideDisabledResponse();
    }

    const url = new URL(request.url);
    const requestedSubject = url.searchParams.get('subjectId');

    const [subjectsRes, personaRes, gates, aiAvailability, chatEntitlement, activityRes, rescueKit] =
      await Promise.all([
        context.db
          .from('subjects')
          .select('id, name, code, slug, semester, sort_order, status')
          .eq('status', 'published')
          .order('sort_order'),
        context.db
          .from('guide_persona_versions')
          .select('lockie_name, tone_dial, emoji_level, hinglish_enabled, greeting_template, style_instructions')
          .eq('is_active', true)
          .maybeSingle(),
        readAllFeatureGates(context.db),
        getStudentAIAvailability(context.db, context.profile.id),
        checkEntitlement(context.db, context.profile.id, 'guide_chat'),
        context.db
          .from('activity_log')
          .select('id, action, status, summary, created_at')
          .eq('user_id', context.profile.id)
          .eq('feature', 'guide_mode')
          .order('created_at', { ascending: false })
          .limit(6),
        readRescueKitWindowState(context.db),
      ]);

    const effectiveSem = await getEffectiveStudentSemester(context.db, context.profile);
    const activeSubjects = (subjectsRes.data ?? []).filter((s) =>
      effectiveSem.allowedSubjectIds.size > 0
        ? effectiveSem.allowedSubjectIds.has(s.id)
        : !s.semester || s.semester === effectiveSem.semesterNumber,
    );
    const primarySubject =
      activeSubjects.find((s) => s.id === requestedSubject) ?? activeSubjects[0] ?? null;

    const nearestExam = await readNearestExamForSubject(
      context.db,
      effectiveSem.semesterNumber,
      primarySubject?.id ?? null,
    );

    const planState = primarySubject
      ? await ensureOrReadStudentPlan(
          context.db,
          context.profile.id,
          primarySubject.id,
          effectiveSem.semesterNumber,
        )
      : { plan: null, items: [], graph: { topics: [], prerequisites: [], readiness: null }, examEvent: nearestExam };

    const todayIst = istDateKey();
    const todayMissions = planState.items.filter(
      (item) => item.scheduled_date <= todayIst || item.status === 'in_progress',
    );

    const persona = normalizePersona(personaRes.data);

    return json({
      enabled: true,
      mode: context.modeState.mode,
      student: {
        id: context.profile.id,
        name: context.profile.full_name || context.profile.nickname || 'there',
        semester: context.profile.semester,
      },
      persona,
      ai: aiAvailability,
      chatEntitlement,
      gates,
      nearestExam,
      subjects: activeSubjects,
      activeSubject: primarySubject,
      plan: planState.plan,
      missions: planState.items,
      todayMissions: todayMissions.length ? todayMissions.slice(0, 8) : planState.items.slice(0, 6),
      readiness: planState.graph.readiness,
      recentActivity: activityRes.data ?? [],
      rescueKit,
    });
  } catch (error) {
    return failure(error);
  }
}
