-- Stage 4: Question Non-Repetition Ledger & Adaptive Quiz Settings

CREATE TABLE IF NOT EXISTS public.student_question_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE CASCADE,
  chapter_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  scope_key text NOT NULL,
  question_id text,
  question_fingerprint text NOT NULL,
  seen_count integer NOT NULL DEFAULT 1 CHECK (seen_count >= 1),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, scope_key, question_fingerprint)
);

CREATE INDEX IF NOT EXISTS student_question_ledger_user_scope_idx
  ON public.student_question_ledger (user_id, scope_key, last_seen_at DESC);

ALTER TABLE public.student_question_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_question_ledger FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_question_ledger TO authenticated;
GRANT ALL ON public.student_question_ledger TO service_role;

DROP POLICY IF EXISTS student_question_ledger_owner ON public.student_question_ledger;
CREATE POLICY student_question_ledger_owner
  ON public.student_question_ledger FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.guide_session_settings
  ADD COLUMN IF NOT EXISTS mastery_question_count integer NOT NULL DEFAULT 5
    CHECK (mastery_question_count BETWEEN 3 AND 10),
  ADD COLUMN IF NOT EXISTS medium_target_ratio numeric(3,2) NOT NULL DEFAULT 0.60
    CHECK (medium_target_ratio BETWEEN 0.00 AND 1.00);
