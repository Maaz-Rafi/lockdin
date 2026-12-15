import { adminContext, failure, json } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);

    const [plansRes, itemsRes, masteryRes, nudgeRes, guideLogsRes] = await Promise.all([
      db.from('study_plans').select('id, user_id, subject_id, status'),
      db.from('plan_items').select('id, study_plan_id, status, scheduled_date'),
      db.from('topic_mastery').select('topic_id, mastery_score, topics(name)'),
      db.from('guide_nudge_events').select('event_type'),
      db
        .from('activity_log')
        .select('user_id, cost_inr, status')
        .eq('feature', 'guide_mode'),
    ]);

    const plans = plansRes.data ?? [];
    const items = itemsRes.data ?? [];
    const completedMissions = items.filter((i) => i.status === 'completed').length;
    const totalMissions = items.length;
    const missionCompletionRate =
      totalMissions > 0 ? Math.round((completedMissions / totalMissions) * 100) : 0;

    // Group average mastery by topic to surface struggling topics without student PII
    const masteryMap = new Map<string, { name: string; totalScore: number; count: number }>();
    for (const m of masteryRes.data ?? []) {
      const row = m as { topic_id: string; mastery_score: number; topics?: { name?: string } | Array<{ name?: string }> };
      const topicName = Array.isArray(row.topics) ? row.topics[0]?.name : row.topics?.name;
      const entry = masteryMap.get(row.topic_id) ?? {
        name: topicName || 'Topic',
        totalScore: 0,
        count: 0,
      };
      entry.totalScore += Number(row.mastery_score ?? 0);
      entry.count += 1;
      masteryMap.set(row.topic_id, entry);
    }

    const strugglingTopics = [...masteryMap.entries()]
      .map(([topicId, info]) => ({
        topicId,
        name: info.name,
        avgMastery: Math.round(info.totalScore / Math.max(1, info.count)),
        attempts: info.count,
      }))
      .filter((t) => t.avgMastery < 65)
      .sort((a, b) => a.avgMastery - b.avgMastery)
      .slice(0, 8);

    const nudgesShown = (nudgeRes.data ?? []).filter((n) => n.event_type === 'shown').length;
    const nudgesClicked = (nudgeRes.data ?? []).filter((n) => n.event_type === 'clicked').length;
    const upgradeConversionRate =
      nudgesShown > 0 ? Math.round((nudgesClicked / nudgesShown) * 100) : 0;

    const logs = guideLogsRes.data ?? [];
    const distinctUsers = new Set(logs.map((l) => l.user_id).filter(Boolean)).size;
    const totalCostInr = logs.reduce((acc, l) => acc + Number(l.cost_inr ?? 0), 0);
    const costPerStudentInr = distinctUsers > 0 ? Number((totalCostInr / distinctUsers).toFixed(2)) : 0;

    const plansWithCompleted = new Set<string>();
    for (const item of items) {
      if (item.status === 'completed' && 'study_plan_id' in item) {
        plansWithCompleted.add(String(item.study_plan_id));
      }
    }
    const dropOffPlans = Math.max(0, plans.length - plansWithCompleted.size);

    return json({
      roadmapsCreated: plans.length,
      totalMissions,
      completedMissions,
      missionCompletionRate,
      strugglingTopics,
      dropOffCount: dropOffPlans,
      nudgesShown,
      nudgesClicked,
      upgradeConversionRate,
      totalCostInr: Number(totalCostInr.toFixed(2)),
      costPerStudentInr,
      activeGuideStudents: distinctUsers,
    });
  } catch (error) {
    return failure(error);
  }
}
