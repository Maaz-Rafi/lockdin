import { istDateKey } from './entitlements.mjs';

const MAX_HEALTHY_DAILY_MINUTES = 210; // Never schedule all-nighters (>3.5h/day)
const DEFAULT_DAILY_HOURS = 2.0;

function addDaysIst(baseDateKey, offsetDays) {
  const base = new Date(`${baseDateKey}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return base.toISOString().slice(0, 10);
}

function diffDaysIst(fromKey, toKey) {
  const from = Date.parse(`${fromKey}T00:00:00.000Z`);
  const to = Date.parse(`${toKey}T00:00:00.000Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

/**
 * Deterministic prerequisite-first topological sort with tie-breaking by pin/importance/weightage/mastery.
 * @param {Array<Record<string, any>>} topics
 * @param {Array<{ topic_id: string; prerequisite_topic_id: string }>} [prerequisites]
 * @param {Map<string, Record<string, any>>} [masteryByTopic]
 */
export function orderTopicsForStudy(topics, prerequisites = [], masteryByTopic = new Map()) {
  const approved = topics.filter((t) => t.status === 'published' || t.status === 'approved');
  const byId = new Map(approved.map((t) => [t.id, t]));
  const inDegree = new Map();
  const dependents = new Map();

  for (const t of approved) {
    inDegree.set(t.id, 0);
    dependents.set(t.id, []);
  }

  for (const edge of prerequisites) {
    if (!byId.has(edge.topic_id) || !byId.has(edge.prerequisite_topic_id)) continue;
    inDegree.set(edge.topic_id, (inDegree.get(edge.topic_id) ?? 0) + 1);
    dependents.get(edge.prerequisite_topic_id).push(edge.topic_id);
  }

  const priorityScore = (t) => {
    const mastery = masteryByTopic.get(t.id);
    const masteryScore = typeof mastery?.mastery_score === 'number' ? mastery.mastery_score : 0;
    const pinBonus = t.admin_pin ? 120 : 0;
    const importance = Number(t.importance ?? 3) * 15;
    const weightage = Number(t.exam_weightage ?? 1) * 1.8;
    const weakness = (100 - masteryScore) * 0.65;
    return pinBonus + importance + weightage + weakness;
  };

  const ready = approved.filter((t) => (inDegree.get(t.id) ?? 0) === 0);
  const sortReady = () => {
    ready.sort((a, b) => {
      const diff = priorityScore(b) - priorityScore(a);
      if (Math.abs(diff) > 0.001) return diff;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0);
    });
  };

  const ordered = [];
  const visited = new Set();
  while (ready.length > 0) {
    sortReady();
    const current = ready.shift();
    if (!current || visited.has(current.id)) continue;
    visited.add(current.id);
    ordered.push(current);

    for (const nextId of dependents.get(current.id) ?? []) {
      const nextDeg = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg <= 0 && !visited.has(nextId)) {
        ready.push(byId.get(nextId));
      }
    }
  }

  // Fallback for any cycle in prerequisites (preserves determinism)
  for (const t of approved) {
    if (!visited.has(t.id)) ordered.push(t);
  }
  return ordered;
}

/**
 * Generates deterministic daily missions across read/learn/practice/checkpoint steps,
 * leaving pre-exam buffer days and respecting already-completed topics.
 * @param {{
 *   subjectId: string;
 *   topics: Array<Record<string, any>>;
 *   prerequisites?: Array<{ topic_id: string; prerequisite_topic_id: string }>;
 *   resourcesByTopic?: Map<string, Array<Record<string, any>>>;
 *   masteryByTopic?: Map<string, Record<string, any>>;
 *   completedTopicIds?: Set<string>;
 *   examEvent?: Record<string, any> | null;
 *   availableHoursPerDay?: number;
 *   existingItems?: Array<Record<string, any>>;
 *   now?: Date;
 * }} input
 */
export function buildRoadmapPlan({
  subjectId,
  topics,
  prerequisites = [],
  resourcesByTopic = new Map(),
  masteryByTopic = new Map(),
  completedTopicIds = new Set(),
  examEvent = null,
  availableHoursPerDay = DEFAULT_DAILY_HOURS,
  existingItems = [],
  now = new Date(),
}) {
  const todayKey = istDateKey(now);
  const examDateKey = examEvent?.start_date ? String(examEvent.start_date).slice(0, 10) : null;
  const rawDaysRemaining = examDateKey ? diffDaysIst(todayKey, examDateKey) : null;

  const healthyDailyMinutes = Math.min(
    MAX_HEALTHY_DAILY_MINUTES,
    Math.max(45, Math.round(Number(availableHoursPerDay || DEFAULT_DAILY_HOURS) * 60)),
  );

  // Reserve 1–3 buffer/revision days right before an exam if enough runway exists
  const horizonDays =
    rawDaysRemaining === null ? 21 : Math.max(1, Math.min(45, rawDaysRemaining));
  const bufferDays = rawDaysRemaining !== null && horizonDays >= 5 ? Math.min(3, Math.floor(horizonDays / 4)) : 0;
  const activeStudyDays = Math.max(1, horizonDays - bufferDays);

  const orderedTopics = orderTopicsForStudy(topics, prerequisites, masteryByTopic);
  const completedSet = new Set(completedTopicIds);
  const preservedCompleted = existingItems.filter((item) => item.status === 'completed');

  // Skip topics already marked completed unless topic mastery dropped shaky (< 60)
  const unfinishedTopics = orderedTopics.filter((t) => {
    const m = masteryByTopic.get(t.id);
    const isWeak = m && m.mastery_score < 60 && m.last_assessed_at;
    return !completedSet.has(t.id) || isWeak;
  });

  const generatedItems = [];
  let dayOffset = 0;
  let dayMinutesUsed = 0;
  let orderCounter = preservedCompleted.length + 1;

  const allocateSlot = (minutes, allowOverflow = false) => {
    while (dayOffset < activeStudyDays - 1 && dayMinutesUsed + minutes > healthyDailyMinutes) {
      dayOffset += 1;
      dayMinutesUsed = 0;
    }
    if (!allowOverflow && dayMinutesUsed + minutes > healthyDailyMinutes && dayOffset < horizonDays - 1) {
      dayOffset += 1;
      dayMinutesUsed = 0;
    }
    const date = addDaysIst(todayKey, Math.min(dayOffset, horizonDays - 1));
    dayMinutesUsed += minutes;
    return date;
  };

  for (const topic of unfinishedTopics) {
    const primaryResource = (resourcesByTopic.get(topic.id) ?? [])[0] ?? null;
    const mastery = masteryByTopic.get(topic.id);
    const isExamCrunched = rawDaysRemaining !== null && rawDaysRemaining <= 2;

    if (primaryResource && !isExamCrunched) {
      const readMinutes = Math.min(35, Math.max(20, Number(topic.importance ?? 3) * 8));
      generatedItems.push({
        topic_id: topic.id,
        mission_type: 'read',
        title: `Master core concepts: ${topic.name}`,
        scheduled_date: allocateSlot(readMinutes),
        estimated_minutes: readMinutes,
        status: 'pending',
        display_order: orderCounter++,
        resource_id: primaryResource.resource_id ?? null,
        page_start: primaryResource.page_start ?? null,
        page_end: primaryResource.page_end ?? null,
      });
    } else {
      const learnMinutes = Math.min(30, Math.max(15, Number(topic.importance ?? 3) * 7));
      generatedItems.push({
        topic_id: topic.id,
        mission_type: 'learn',
        title: `Lock intuition & formulas: ${topic.name}`,
        scheduled_date: allocateSlot(learnMinutes),
        estimated_minutes: learnMinutes,
        status: 'pending',
        display_order: orderCounter++,
        resource_id: primaryResource?.resource_id ?? null,
        page_start: primaryResource?.page_start ?? null,
        page_end: primaryResource?.page_end ?? null,
      });
    }

    const practiceMinutes = mastery && mastery.mastery_score < 60 ? 30 : 20;
    generatedItems.push({
      topic_id: topic.id,
      mission_type: 'practice',
      title: `Solve & spot traps: ${topic.name}`,
      scheduled_date: allocateSlot(practiceMinutes),
      estimated_minutes: practiceMinutes,
      status: 'pending',
      display_order: orderCounter++,
      resource_id: primaryResource?.resource_id ?? null,
      page_start: primaryResource?.page_start ?? null,
      page_end: primaryResource?.page_end ?? null,
    });
  }

  // Schedule final revision/checkpoint blocks on buffer days (or final day when pinned topics exist)
  const checkpointTopics = orderedTopics.filter((t) => t.admin_pin || (t.importance ?? 3) >= 4).slice(0, 4);
  const revisionStartDay = Math.max(0, horizonDays - Math.max(1, bufferDays));
  for (let i = 0; i < checkpointTopics.length; i += 1) {
    const t = checkpointTopics[i];
    const targetDay = addDaysIst(todayKey, Math.min(horizonDays - 1, revisionStartDay + (i % Math.max(1, bufferDays))));
    generatedItems.push({
      topic_id: t.id,
      mission_type: 'checkpoint',
      title: `Exam readiness check: ${t.name}`,
      scheduled_date: targetDay,
      estimated_minutes: 25,
      status: 'pending',
      display_order: orderCounter++,
      resource_id: (resourcesByTopic.get(t.id) ?? [])[0]?.resource_id ?? null,
      page_start: null,
      page_end: null,
    });
  }

  return {
    subjectId,
    examId: examEvent?.id ?? null,
    targetExamAt: examDateKey ? `${examDateKey}T09:00:00+05:30` : null,
    daysRemaining: rawDaysRemaining,
    bufferDays,
    healthyDailyMinutes,
    preservedCompletedCount: preservedCompleted.length,
    items: generatedItems,
  };
}

/**
 * Idempotent replanning: preserves completed missions, avoids unnecessary churn when untouched,
 * and triggers cleanly when missed items > 0 or weak mastery appears.
 * @param {{
 *   existingPlan: Record<string, any>;
 *   existingItems?: Array<Record<string, any>>;
 *   topics: Array<Record<string, any>>;
 *   prerequisites?: Array<{ topic_id: string; prerequisite_topic_id: string }>;
 *   resourcesByTopic?: Map<string, Array<Record<string, any>>>;
 *   masteryByTopic?: Map<string, Record<string, any>>;
 *   completedTopicIds?: Set<string>;
 *   examEvent?: Record<string, any> | null;
 *   force?: boolean;
 *   now?: Date;
 * }} input
 */
export function replanRoadmap({
  existingPlan,
  existingItems = [],
  topics,
  prerequisites = [],
  resourcesByTopic = new Map(),
  masteryByTopic = new Map(),
  completedTopicIds = new Set(),
  examEvent = null,
  force = false,
  now = new Date(),
}) {
  const todayKey = istDateKey(now);
  const missedItems = existingItems.filter(
    (item) => (item.status === 'pending' || item.status === 'in_progress') && item.scheduled_date < todayKey,
  );
  const weakAssessedTopics = [...masteryByTopic.values()].filter(
    (m) => m.last_assessed_at && m.mastery_score < 60,
  );

  const shouldReplan = force || missedItems.length > 0 || weakAssessedTopics.length > 0 || existingItems.length === 0;
  if (!shouldReplan) {
    return {
      changed: false,
      reason: 'up_to_date',
      missedCount: 0,
      version: existingPlan?.version ?? 1,
      items: existingItems,
    };
  }

  const nextPlan = buildRoadmapPlan({
    subjectId: existingPlan?.subject_id,
    topics,
    prerequisites,
    resourcesByTopic,
    masteryByTopic,
    completedTopicIds,
    examEvent,
    availableHoursPerDay: existingPlan?.available_hours_per_day ?? DEFAULT_DAILY_HOURS,
    existingItems,
    now,
  });

  // Do not replace pending missions that are already scheduled cleanly for today/future if force is false & only weak items changed unless different
  const pendingExistingSignature = existingItems
    .filter((i) => i.status !== 'completed')
    .map((i) => `${i.topic_id}:${i.mission_type}:${i.scheduled_date}`)
    .join('|');
  const nextSignature = nextPlan.items
    .map((i) => `${i.topic_id}:${i.mission_type}:${i.scheduled_date}`)
    .join('|');

  if (!force && pendingExistingSignature === nextSignature && existingItems.length > 0) {
    return {
      changed: false,
      reason: 'idempotent_match',
      missedCount: missedItems.length,
      version: existingPlan?.version ?? 1,
      items: existingItems,
    };
  }

  const reason =
    missedItems.length > 0
      ? 'missed_scheduled_work'
      : weakAssessedTopics.length > 0
        ? 'weak_topic_mastery'
        : 'manual_or_exam_shift';

  return {
    changed: true,
    reason,
    missedCount: missedItems.length,
    version: (existingPlan?.version ?? 0) + 1,
    targetExamAt: nextPlan.targetExamAt,
    items: nextPlan.items,
  };
}

export function describeReplanReason(reason) {
  switch (reason) {
    case 'missed_scheduled_work':
      return 'Behind schedule — shifted missed sessions forward cleanly.';
    case 'weak_topic_mastery':
      return 'Weak topic spotted — added targeted revision before exam buffer.';
    case 'manual_or_exam_shift':
      return 'Exam window or syllabus focus updated — rebalanced remaining days.';
    case 'initial_plan':
      return 'Ordered prerequisites first, then pinned and high-weightage exam topics.';
    default:
      return 'Plan is synced with your latest progress.';
  }
}

function classifyScheduleBlockType(missionType) {
  if (missionType === 'checkpoint') return 'test';
  if (missionType === 'practice') return 'practice';
  if (missionType === 'read' || missionType === 'learn') return 'learn';
  return 'revise';
}

function describeBlockOutcome(mission) {
  const cleanTitle = String(mission.title || '').replace(/^[^:]+:\s*/, '').trim() || 'this topic';
  if (mission.mission_type === 'checkpoint') {
    return {
      goal: `Timed recall test on ${cleanTitle}`,
      outcome: 'Pass >= 80% without hints to mark topic exam-ready.',
    };
  }
  if (mission.mission_type === 'practice') {
    return {
      goal: `Work through practice problems & traps in ${cleanTitle}`,
      outcome: 'Resolve common mistakes and verify key formulas.',
    };
  }
  return {
    goal: `Build core understanding of ${cleanTitle} from slides`,
    outcome: 'Explain the intuition cleanly and note key citations.',
  };
}

/**
 * Produces day-by-day descriptive roadmap blocks with Day N of M, time-boxes,
 * measurable outcomes, rationale ("Why this plan?"), and buffer/sample-paper guidance.
 * @param {Array<Record<string, any>>} [items]
 * @param {Record<string, any> | null} [examEvent]
 * @param {{ replanReason?: string; now?: Date }} [options]
 */
export function buildDescriptiveDaySchedule(items = [], examEvent = null, options = {}) {
  const todayKey = istDateKey(options.now instanceof Date ? options.now : new Date());
  const examDateKey = examEvent?.start_date ? String(examEvent.start_date).slice(0, 10) : null;
  const replanReason = String(options.replanReason || 'initial_plan');
  const sorted = [...items].sort((a, b) => {
    const dCmp = String(a.scheduled_date || '').localeCompare(String(b.scheduled_date || ''));
    if (dCmp !== 0) return dCmp;
    return Number(a.display_order || 0) - Number(b.display_order || 0);
  });

  const byDate = new Map();
  for (const item of sorted) {
    const key = String(item.scheduled_date || todayKey).slice(0, 10);
    const list = byDate.get(key) ?? [];
    list.push(item);
    byDate.set(key, list);
  }

  const dateKeys = [...byDate.keys()].sort();
  const totalDays = Math.max(1, dateKeys.length);

  const days = dateKeys.map((dateKey, idx) => {
    const dayItems = byDate.get(dateKey) ?? [];
    const totalMinutes = dayItems.reduce((acc, m) => acc + Number(m.estimated_minutes || 20), 0);
    const completedInDay = dayItems.filter((m) => m.status === 'completed').length;
    const daysRemaining = examDateKey ? diffDaysIst(dateKey, examDateKey) : null;
    const isFinalPreExamDay = daysRemaining !== null && daysRemaining <= 1;

    const blocks = dayItems.map((m) => {
      const desc = describeBlockOutcome(m);
      return {
        id: m.id ?? `${dateKey}-${m.topic_id}-${m.mission_type}`,
        topic_id: m.topic_id,
        blockType: classifyScheduleBlockType(m.mission_type),
        title: m.title,
        goal: desc.goal,
        measurableOutcome: desc.outcome,
        estimatedMinutes: Number(m.estimated_minutes || 20),
        status: m.status || 'pending',
        resourceId: m.resource_id ?? null,
        pageStart: m.page_start ?? null,
        pageEnd: m.page_end ?? null,
      };
    });

    if (totalMinutes >= 75) {
      blocks.push({
        id: `rest-${dateKey}`,
        topic_id: null,
        blockType: 'rest',
        title: 'Healthy break & recall pause',
        goal: 'Step away 10–15 minutes between heavy blocks',
        measurableOutcome: 'Consolidate memory without burnout.',
        estimatedMinutes: 15,
        status: 'pending',
        resourceId: null,
        pageStart: null,
        pageEnd: null,
      });
    }

    const primaryTopics = dayItems
      .slice(0, 2)
      .map((m) => String(m.title || '').replace(/^[^:]+:\s*/, '').trim())
      .filter(Boolean);

    const dayGoal = isFinalPreExamDay
      ? 'Light high-yield buffer: timed sample check + calm last-night summary.'
      : primaryTopics.length
        ? `Complete ${primaryTopics.join(' & ')} (${blocks.length} focused blocks).`
        : 'Steady topic progress & recall.';

    return {
      date: dateKey,
      dayNumber: idx + 1,
      totalDays,
      dayLabel: `Day ${idx + 1} of ${totalDays}`,
      daysRemaining,
      totalMinutes,
      completedCount: completedInDay,
      missionCount: dayItems.length,
      dayGoal,
      isBufferOrSampleDay: isFinalPreExamDay || dayItems.some((m) => m.mission_type === 'checkpoint'),
      blocks,
    };
  });

  return {
    whyThisPlan: describeReplanReason(replanReason),
    replanReason,
    examDate: examDateKey,
    days,
  };
}

export function computeExamReadiness(topics, masteryByTopic = new Map(), completedTopicIds = new Set()) {
  const approved = topics.filter((t) => t.status === 'published' || t.status === 'approved');
  if (approved.length === 0) {
    return { totalTopics: 0, strongCount: 0, shakyCount: 0, untouchedCount: 0, focusTopicId: null, readinessPercent: 0 };
  }

  let totalWeight = 0;
  let earnedWeight = 0;
  let strongCount = 0;
  let shakyCount = 0;
  let untouchedCount = 0;
  let focusTopicId = null;
  let topFocusPriority = -1;

  for (const t of approved) {
    const w = Math.max(1, Number(t.importance ?? 3)) * Math.max(0.5, Number(t.exam_weightage ?? 1));
    totalWeight += w;
    const mastery = masteryByTopic.get(t.id);
    const completed = completedTopicIds.has(t.id);
    const score = mastery
      ? Number(mastery.mastery_score ?? 0)
      : completed
        ? 85
        : 0;

    if (score >= 75) strongCount += 1;
    else if (score > 0 || mastery?.last_assessed_at) shakyCount += 1;
    else untouchedCount += 1;

    earnedWeight += w * (score / 100);

    if (score < 75) {
      const p = (t.admin_pin ? 1000 : 0) + Number(t.importance ?? 3) * 20 + Number(t.exam_weightage ?? 1) * 5 - score;
      if (p > topFocusPriority) {
        topFocusPriority = p;
        focusTopicId = t.id;
      }
    }
  }

  return {
    totalTopics: approved.length,
    strongCount,
    shakyCount,
    untouchedCount,
    focusTopicId,
    readinessPercent: totalWeight > 0 ? Math.min(100, Math.round((earnedWeight / totalWeight) * 100)) : 0,
  };
}
