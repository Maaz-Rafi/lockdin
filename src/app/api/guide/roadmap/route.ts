import { failure, json } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { ensureOrReadStudentPlan } from '@/lib/guide/plans-server';
import { checkEntitlement } from '@/lib/guide/entitlements-server';

export async function GET(request: Request) {
  try {
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();

    const entitlement = await checkEntitlement(context.db, context.profile.id, 'guide_roadmap');
    if (!entitlement.allowed) return json({ error: entitlement.message, entitlement }, 403);

    const url = new URL(request.url);
    let subjectId = url.searchParams.get('subjectId');
    if (!subjectId) {
      const { data: firstSub } = await context.db
        .from('subjects')
        .select('id')
        .eq('status', 'published')
        .order('sort_order')
        .limit(1)
        .maybeSingle();
      subjectId = firstSub?.id ?? null;
    }

    if (!subjectId) {
      return json({ plan: null, items: [], readiness: null, examEvent: null });
    }

    const state = await ensureOrReadStudentPlan(
      context.db,
      context.profile.id,
      subjectId,
      context.profile.semester,
    );

    return json({
      plan: state.plan,
      items: state.items,
      readiness: state.graph.readiness,
      examEvent: state.examEvent,
      topicsCount: state.graph.topics.length,
    });
  } catch (error) {
    return failure(error);
  }
}
