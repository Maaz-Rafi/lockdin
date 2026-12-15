-- Allow mission completions to award idempotent XP once per (kind='mission', mission_id, student_id)
ALTER TABLE public.student_xp_awards DROP CONSTRAINT IF EXISTS student_xp_awards_kind_check;
ALTER TABLE public.student_xp_awards ADD CONSTRAINT student_xp_awards_kind_check
  CHECK (kind IN ('doubt_asked', 'doubt_solved', 'quiz', 'battle', 'mission'));

DROP INDEX IF EXISTS public.student_xp_doubt_idx;
CREATE UNIQUE INDEX student_xp_doubt_idx ON public.student_xp_awards(kind, source_id)
  WHERE kind NOT IN ('quiz', 'battle', 'mission');
