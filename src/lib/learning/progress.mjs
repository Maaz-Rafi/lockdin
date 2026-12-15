export function isChapterCompleted({
  manuallyCompleted = false,
  requiredTopicsCount = 0,
  lockedTopicsCount = 0,
}) {
  if (manuallyCompleted) return true;
  const req = Math.max(0, Number(requiredTopicsCount) || 0);
  const locked = Math.max(0, Number(lockedTopicsCount) || 0);
  // Explicit guard against vacuous truth when a chapter has 0 linked required topics
  return req > 0 && locked >= req;
}

export function summarizeCanonicalProgress(chapterRows = []) {
  const bySubject = new Map();
  let totalChapters = 0;
  let completedChapters = 0;
  let totalWeight = 0;
  let weightedSum = 0;
  let assessedTopics = 0;

  for (const row of chapterRows) {
    const subjectId = String(row.subject_id);
    const done = isChapterCompleted({
      manuallyCompleted: Boolean(row.manually_completed),
      requiredTopicsCount: Number(row.required_topics_count ?? 0),
      lockedTopicsCount: Number(row.locked_topics_count ?? 0),
    });

    totalChapters += 1;
    if (done) completedChapters += 1;

    const wTotal = Number(row.weight_total ?? 0);
    const wSum = Number(row.weighted_mastery_sum ?? 0);
    const assessed = Number(row.assessed_topics_count ?? 0);
    totalWeight += wTotal;
    weightedSum += wSum;
    assessedTopics += assessed;

    const curr = bySubject.get(subjectId) ?? {
      subjectId,
      totalChapters: 0,
      completedChapters: 0,
      completionPercent: 0,
      weightTotal: 0,
      weightedMasterySum: 0,
      assessedTopicsCount: 0,
      readinessPercent: null,
      readinessLabel: 'Not assessed',
    };
    curr.totalChapters += 1;
    if (done) curr.completedChapters += 1;
    curr.weightTotal += wTotal;
    curr.weightedMasterySum += wSum;
    curr.assessedTopicsCount += assessed;
    curr.completionPercent = curr.totalChapters > 0
      ? Math.round((curr.completedChapters * 100) / curr.totalChapters)
      : 0;
    if (curr.assessedTopicsCount > 0 && curr.weightTotal > 0) {
      curr.readinessPercent = Math.round(curr.weightedMasterySum / curr.weightTotal);
      curr.readinessLabel = `${curr.readinessPercent}% ready`;
    }
    bySubject.set(subjectId, curr);
  }

  const completionPercent = totalChapters > 0 ? Math.round((completedChapters * 100) / totalChapters) : 0;
  const readinessPercent = assessedTopics > 0 && totalWeight > 0 ? Math.round(weightedSum / totalWeight) : null;

  return {
    totalChapters,
    completedChapters,
    completionPercent,
    readinessPercent,
    readinessLabel: readinessPercent === null ? 'Not assessed' : `${readinessPercent}% ready`,
    subjects: Array.from(bySubject.values()),
  };
}
