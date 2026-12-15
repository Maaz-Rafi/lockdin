import { adminContext, failure, json } from '@/lib/learning/server';
import { readSafeBatchInsights } from '@/lib/guide/batch-insights-server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);

    const [
      plansRes,
      itemsRes,
      masteryRes,
      nudgeRes,
      guideLogsRes,
      teachBackRes,
      mistakesRes,
      mistakeReviewsRes,
      nudgePrefsRes,
      nudgeDeliveriesRes,
      batchInsights,
    ] = await Promise.all([
      db.from('study_plans').select('id, user_id, subject_id, status'),
      db.from('plan_items').select('id, study_plan_id, status, scheduled_date'),
      db.from('topic_mastery').select('topic_id, mastery_score, topics(name)'),
      db.from('guide_nudge_events').select('event_type'),
      db
        .from('activity_log')
        .select('user_id, cost_inr, status')
        .eq('feature', 'guide_mode'),
      db.from('teachback_sessions').select('status, previous_mastery, resulting_mastery'),
      db.from('mistake_items').select('id', { count: 'exact', head: true }),
      db.from('mistake_reviews').select('id', { count: 'exact', head: true }),
      db.from('guide_notification_preferences').select('opted_in'),
      db.from('guide_nudge_deliveries').select('status'),
      readSafeBatchInsights(db, { days: 7 }),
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

    const tbSessions = teachBackRes.data ?? [];
    const tbCompleted = tbSessions.filter((s) => s.status === 'completed');
    const tbCompletionRate = tbSessions.length
      ? Math.round((tbCompleted.length / tbSessions.length) * 100)
      : 0;
    const tbAvgDelta = tbCompleted.length
      ? Math.round(
          tbCompleted.reduce(
            (sum, s) => sum + (Number(s.resulting_mastery ?? 0) - Number(s.previous_mastery ?? 0)),
            0,
          ) / tbCompleted.length,
        )
      : 0;

    const prefsList = nudgePrefsRes.data ?? [];
    const optedInCount = prefsList.filter((p) => p.opted_in).length;
    const nudgeOptInRate = prefsList.length
      ? Math.round((optedInCount / prefsList.length) * 100)
      : 0;
    const deliveries = nudgeDeliveriesRes.data ?? [];
    const snoozedOrDismissed = deliveries.filter(
      (d) => d.status === 'dismissed' || d.status === 'snoozed',
    ).length;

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
      teachBack: {
        sessions: tbSessions.length,
        completionRate: tbCompletionRate,
        avgMasteryDelta: tbAvgDelta,
      },
      mistakeNotebook: {
        itemsCreated: mistakesRes.count ?? 0,
        reviewsCompleted: mistakeReviewsRes.count ?? 0,
      },
      batchInsights: {
        cohortSize: batchInsights.cohortSize,
        thresholdMet: batchInsights.thresholdMet,
        suppressedCount: batchInsights.suppressedCount,
      },
      nudgesSummary: {
        optInRate: nudgeOptInRate,
        deliveries: deliveries.length,
        snoozedOrDismissed,
      },
    });
  } catch (error) {
    return failure(error);
  }
}
