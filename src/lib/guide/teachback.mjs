export const TEACHBACK_OPENING_PROMPT =
  "Okay, teach me this. I'll pretend I'm new to the topic.";

export const MAX_TEACHBACK_STUDENT_TURNS = 3;

export function computeTeachBackMastery({
  previousMastery = 0,
  rubric = {},
}) {
  const core = Boolean(rubric.coreConceptUnderstood);
  const terms = Boolean(rubric.terminologyUsedCorrectly);
  const structured = Boolean(rubric.logicallyStructured);
  const example = Boolean(rubric.applicationIncluded);
  const hasMajorMisconception = Boolean(rubric.missingPoint && !core);

  const points =
    (core ? 45 : 15) +
    (terms ? 20 : 0) +
    (structured ? 15 : 0) +
    (example ? 20 : 0);

  const rubricScore = hasMajorMisconception ? Math.min(points, 35) : points;
  const prev = Math.max(0, Math.min(100, Number(previousMastery) || 0));

  // Do not mark mastery complete merely for submitting; require genuine rubric evidence
  const resultingMastery =
    rubricScore >= 75
      ? Math.max(prev, Math.round(prev * 0.35 + rubricScore * 0.65))
      : Math.round(prev * 0.6 + rubricScore * 0.4);

  const evidencePassed = core && rubricScore >= 60;
  return {
    rubricScore,
    resultingMastery: Math.max(0, Math.min(100, resultingMastery)),
    evidencePassed,
    status: resultingMastery >= 75 ? 'strong' : resultingMastery >= 40 ? 'shaky' : 'weak',
  };
}

export function sanitizeTeachBackTurnSummary(text, prefix = 'Teach-back') {
  const clean = String(text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = `${prefix}: ${clean || 'Submitted explanation'}`;
  return base.slice(0, 120);
}
