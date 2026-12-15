import { failure, json } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { istDateKey } from '@/lib/guide/entitlements.mjs';

export async function GET(request: Request) {
  try {
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();

    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');

    let query = context.db
      .from('plan_items')
      .select('id, study_plan_id, topic_id, mission_type, title, scheduled_date, estimated_minutes, status, display_order, resource_id, page_start, page_end, completed_at, study_plans!inner(subject_id), topics(name), resources(title)')
      .eq('user_id', context.profile.id)
      .order('scheduled_date', { ascending: true })
      .order('display_order', { ascending: true })
      .limit(100);

    if (subjectId) {
      query = query.eq('study_plans.subject_id', subjectId);
    }

    const { data, error } = await query;
    if (error) return json({ missions: [], today: [] });

    const todayKey = istDateKey();
    const missions = data ?? [];
    const today = missions.filter(
      (m) => m.scheduled_date <= todayKey || m.status === 'in_progress',
    );

    return json({ missions, today });
  } catch (error) {
    return failure(error);
  }
}
