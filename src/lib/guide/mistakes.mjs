export const MISTAKE_OUTCOMES = ['again', 'difficult', 'understood', 'easy'];

export function computeNextMistakeSchedule({
  outcome,
  intervalDays = 1,
  repetitionCount = 0,
  easeFactor = 2.3,
  now = new Date(),
  nearestExamAt = null,
}) {
  const currentInterval = Math.max(1, Number(intervalDays) || 1);
  const reps = Math.max(0, Number(repetitionCount) || 0);
  let nextEase = Math.max(1.3, Math.min(2.8, Number(easeFactor) || 2.3));
  let nextInterval = 1;
  let nextReps = reps;
  let nextStatus = 'scheduled';

  if (outcome === 'again') {
    nextInterval = 1;
    nextReps = 0;
    nextEase = Math.max(1.3, Number((nextEase - 0.2).toFixed(2)));
    nextStatus = 'due';
  } else if (outcome === 'difficult') {
    nextInterval = Math.max(1, Math.round(currentInterval * 1.2));
    nextReps = reps + 1;
    nextEase = Math.max(1.3, Number((nextEase - 0.1).toFixed(2)));
  } else if (outcome === 'understood') {
    nextInterval = reps === 0 ? 2 : Math.round(currentInterval * nextEase);
    nextReps = reps + 1;
    nextStatus = nextInterval >= 14 ? 'mastered' : 'scheduled';
  } else if (outcome === 'easy') {
    nextInterval = reps === 0 ? 4 : Math.round(currentInterval * (nextEase + 0.35));
    nextReps = reps + 1;
    nextEase = Math.min(2.8, Number((nextEase + 0.1).toFixed(2)));
    nextStatus = nextInterval >= 14 ? 'mastered' : 'scheduled';
  }

  // Cap review interval before an approaching exam so the student revises in time
  if (nearestExamAt) {
    const examMs = Date.parse(nearestExamAt);
    const nowMs = now.getTime();
    if (Number.isFinite(examMs) && examMs > nowMs) {
      const daysToExam = Math.max(1, Math.floor((examMs - nowMs) / 86400000));
      const maxPreExamInterval = Math.max(1, daysToExam - 1);
      if (nextInterval > maxPreExamInterval && outcome !== 'again') {
        nextInterval = maxPreExamInterval;
      }
    }
  }

  nextInterval = Math.max(1, Math.min(30, nextInterval));
  const nextReviewAt = new Date(now.getTime() + nextInterval * 86400000).toISOString();

  return {
    nextIntervalDays: nextInterval,
    nextRepetitionCount: nextReps,
    nextEaseFactor: nextEase,
    nextStatus,
    nextReviewAt,
  };
}
