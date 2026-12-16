/**
 * Pure competition-ranking & XP payout calculations for Group Battles.
 * Keeps standard competition tie-skipping (1, 1, 3) and XP tiers (200 / 100 / 50 / 10)
 * strictly aligned with public.finalize_group_battle().
 */

export function scoreAnswerPoints(isCorrect, timerSeconds, elapsedMs) {
  if (!isCorrect) return 0;
  const windowMs = Math.max(1000, Number(timerSeconds || 30) * 1000);
  const clampedElapsed = Math.max(0, Math.min(windowMs, Number(elapsedMs || 0)));
  return 100 + Math.floor((50 * (windowMs - clampedElapsed)) / windowMs);
}

export function rankAndAwardGroupParticipants(participants) {
  const playing = participants
    .filter((p) => p.is_playing)
    .map((p) => ({
      ...p,
      score: Number(p.score ?? 0),
      correct_count: Number(p.correct_count ?? 0),
      total_response_ms: Number(p.total_response_ms ?? 0),
      answered_count: Number(p.answered_count ?? 0),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.correct_count - a.correct_count ||
        a.total_response_ms - b.total_response_ms,
    );

  let lastRank = 0;
  let prevScore = null;
  let prevCorrect = null;

  return playing.map((entry, idx) => {
    const rank =
      prevScore !== null && entry.score === prevScore && entry.correct_count === prevCorrect
        ? lastRank
        : idx + 1;
    lastRank = rank;
    prevScore = entry.score;
    prevCorrect = entry.correct_count;

    let xp = 0;
    if (entry.answered_count > 0) {
      if (rank === 1) xp = 200;
      else if (rank === 2) xp = 100;
      else if (rank === 3) xp = 50;
      else xp = 10;
    }

    return {
      ...entry,
      final_rank: rank,
      xp_awarded: xp,
    };
  });
}
