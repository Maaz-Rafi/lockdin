/** One free Guide Home session per student: one chapter, picked once. LOCKD+ opens the rest. */

const FREE_REASONS = ['upgrade_required', 'launch_pass_required', 'monthly_free_exhausted', 'trial_exhausted'];

/** True for a student who may only use a free session. Never true for members, or while an admin keeps sessions free. */
export const isFreeOnly = (entitlement) =>
  Boolean(entitlement) &&
  (entitlement.useTrialCredit === true ||
    entitlement.useMonthlyFree === true ||
    entitlement.accessSource === 'free_trial' ||
    FREE_REASONS.includes(entitlement.reason));

const LEAVES_CHAPTER = [
  'select_exam', 'full_prep', 'prep_next', 'set_scope', 'plan_for_me', 'add_chapter', 'next_chapter_in_syllabus', 'switch_subject', 'new_session',
];

/** Would this step take the student out of the one chapter they picked? */
export const leavesChapter = (action, payload, chapterId) =>
  LEAVES_CHAPTER.includes(action) ||
  (['start_chapter', 'select_topics'].includes(action) && Boolean(payload?.chapterId || action === 'start_chapter') && payload?.chapterId !== chapterId);

/** Drops buttons that lead out of the chapter. Where the chapter ends, one button shows what is next. */
export function chapterChips(chips, chapterId) {
  const kept = chips.filter((chip) => !leavesChapter(chip.action, chip.payload, chapterId));
  const ended = chips.some((chip) => ['next_chapter_in_syllabus', 'new_session'].includes(chip.action));
  return ended
    ? [...kept, { id: 'free-more', label: 'Next chapter 🔓', action: 'next_chapter_in_syllabus', variant: kept.some((chip) => chip.variant === 'primary') ? 'secondary' : 'primary' }]
    : kept;
}
