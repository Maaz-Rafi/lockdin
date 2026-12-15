export const MIN_COHORT_THRESHOLD = 10;

export const BATCH_PRIVACY_EMPTY_MESSAGE =
  'Batch insights will appear when enough students have contributed.';

export function sanitizeBatchInsights(raw) {
  const cohortSize = Number(raw?.cohortSize ?? 0);
  const thresholdMet = Boolean(raw?.thresholdMet) && cohortSize >= MIN_COHORT_THRESHOLD;

  if (!thresholdMet) {
    return {
      cohortSize,
      thresholdMet: false,
      minThreshold: MIN_COHORT_THRESHOLD,
      suppressedCount: 0,
      topics: [],
      sentences: [],
      privacyMessage: BATCH_PRIVACY_EMPTY_MESSAGE,
    };
  }

  const rawTopics = Array.isArray(raw?.topics) ? raw.topics : [];
  const safeTopics = rawTopics.filter(
    (t) => Number(t?.studentCountBucket ?? 0) >= MIN_COHORT_THRESHOLD,
  );

  const sentences = [];
  if (safeTopics.length > 0) {
    const top = safeTopics[0];
    sentences.push(`Most students are revising ${top.topicName} this week.`);
    const difficult = [...safeTopics].sort((a, b) => a.avgMastery - b.avgMastery)[0];
    if (difficult && difficult.avgMastery < 60) {
      sentences.push(`The class is finding ${difficult.topicName} more challenging (avg ${difficult.avgMastery}%).`);
    }
  }

  return {
    cohortSize,
    thresholdMet: true,
    minThreshold: MIN_COHORT_THRESHOLD,
    suppressedCount: Number(raw?.suppressedCount ?? 0),
    topics: safeTopics.map((t) => ({
      topicId: String(t.topicId),
      topicName: String(t.topicName),
      studentCountBucket: Number(t.studentCountBucket),
      avgMastery: Number(t.avgMastery),
    })),
    sentences,
    privacyMessage: '',
  };
}
