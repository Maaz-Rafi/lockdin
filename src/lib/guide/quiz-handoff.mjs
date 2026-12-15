export function buildQuizHandoffUrl({
  subjectSlug,
  chapterId,
  topicId,
  difficulty = 'medium',
  count = 5,
}) {
  const params = new URLSearchParams();
  if (subjectSlug) params.set('subject', subjectSlug);
  if (chapterId) params.set('chapter', chapterId);
  if (topicId) params.set('topic', topicId);
  if (['easy', 'medium', 'hard'].includes(difficulty)) params.set('difficulty', difficulty);
  if (Number.isInteger(count) && count >= 1 && count <= 60) params.set('count', String(count));
  const qs = params.toString();
  return qs ? `/quiz?${qs}` : '/quiz';
}

export function buildBattleHandoffUrl({
  subjectId,
  chapterId,
  difficulty = 'medium',
  count = 5,
}) {
  const params = new URLSearchParams();
  if (subjectId) params.set('subject', subjectId);
  if (chapterId) params.set('chapter', chapterId);
  if (['easy', 'medium', 'hard'].includes(difficulty)) params.set('difficulty', difficulty);
  if ([5, 10, 15].includes(Number(count))) params.set('count', String(count));
  const qs = params.toString();
  return qs ? `/arena/create?${qs}` : '/arena/create';
}

export function computeMasteryUpdate({
  previousScore = 0,
  correctCount = 0,
  totalCount = 1,
}) {
  const safeTotal = Math.max(1, Number(totalCount) || 1);
  const ratio = Math.max(0, Math.min(1, Number(correctCount) / safeTotal));
  const sessionPct = Math.round(ratio * 100);
  const prev = Math.max(0, Math.min(100, Number(previousScore) || 0));
  const nextScore = prev === 0 ? sessionPct : Math.round(prev * 0.45 + sessionPct * 0.55);
  const status = nextScore >= 75 ? 'strong' : nextScore >= 40 ? 'shaky' : 'weak';
  return {
    nextScore,
    sessionPct,
    status,
    needsRevision: sessionPct < 65,
  };
}
