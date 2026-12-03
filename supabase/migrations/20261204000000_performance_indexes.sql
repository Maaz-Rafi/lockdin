-- Additive performance indexes for hot student, battle, task, feedback, and moderation queries.

CREATE INDEX IF NOT EXISTS battle_bank_lookup_idx
  ON public.battle_bank (subject_id, difficulty, status);

CREATE INDEX IF NOT EXISTS ranked_battles_status_created_idx
  ON public.ranked_battles (status, created_at DESC);

CREATE INDEX IF NOT EXISTS student_tasks_owner_status_idx
  ON public.student_tasks (student_id, completed, created_at DESC);

CREATE INDEX IF NOT EXISTS student_feedback_status_created_idx
  ON public.student_feedback (status, created_at DESC);

CREATE INDEX IF NOT EXISTS hub_reports_status_created_idx
  ON public.hub_reports (status, created_at DESC);
