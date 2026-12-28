/** The XP numbers students see. The database does the paying: supabase/migrations/20270102000001_xp_pots.sql. */
export const STAKE = 25;
export const MIN_GROUP = 4;
export const DAILY_LOSS = 100;
export const DAILY_ANSWERS = 300;
/** XP for each right answer. */
export const QUIZ_XP = { easy: 5, medium: 10, hard: 15 };
export const BATTLE_XP = { easy: 2, medium: 4, hard: 6 };
export const TOPIC_TEST_XP = { easy: 15, medium: 25, hard: 40 };
export const TUTOR_TOPIC_XP = 20;
export const TUTOR_CHAPTER_XP = 50;

/**
 * What 1st, 2nd and 3rd take when this many people paid in: 60/30/10, or 70/30 with 3 or 4.
 * @param {number} players
 * @returns {number[]}
 */
export function prizes(players) {
  const pot = players * STAKE;
  const second = Math.floor((pot * 30) / 100);
  if (players < 3) return [pot];
  if (players < 5) return [pot - second, second];
  const third = Math.floor(pot / 10);
  return [pot - second - third, second, third];
}

/** "+25", "-25" with a real minus sign, or "0". @param {number} xp */
export const signed = (xp) => (xp > 0 ? `+${xp}` : xp < 0 ? `\u2212${-xp}` : '0');

/** A topic test pays by how hard most of its questions were. @param {Array<string | undefined>} levels */
export function topicTestXp(levels) {
  const hard = levels.filter((level) => level === 'hard' || level === 'exam_killer').length;
  const easy = levels.filter((level) => level === 'easy').length;
  if (levels.length && hard * 2 >= levels.length) return TOPIC_TEST_XP.hard;
  return levels.length && easy * 2 >= levels.length ? TOPIC_TEST_XP.easy : TOPIC_TEST_XP.medium;
}
