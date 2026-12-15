-- Stage 5: Timed Sample Paper Attempts & Exam Finishing Feature Gates

CREATE TABLE IF NOT EXISTS public.sample_paper_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  exam_id uuid REFERENCES public.exam_events(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'Timed Practice Paper',
  duration_minutes integer NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 10 AND 180),
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  score integer NOT NULL DEFAULT 0,
  max_score integer NOT NULL DEFAULT 0,
  topic_breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted')),
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sample_paper_attempts_user_idx
  ON public.sample_paper_attempts (user_id, subject_id, created_at DESC);

ALTER TABLE public.sample_paper_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sample_paper_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.sample_paper_attempts TO authenticated;
GRANT ALL ON public.sample_paper_attempts TO service_role;
CREATE POLICY sample_paper_attempts_owner_read
  ON public.sample_paper_attempts FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

INSERT INTO public.feature_gates (feature_key, tier, daily_limit, free_trial_credits, enabled, title, description)
VALUES
  (
    'sample_paper',
    'launch_pass',
    1,
    1,
    true,
    'Timed Sample Papers',
    'Mock exam papers generated from approved course banks with topic breakdown.'
  ),
  (
    'last_points',
    'free',
    5,
    0,
    true,
    'Last-Minute Points & Formula Sheet',
    'One-screen formulas, one-liners, and personal mistake traps before exams.'
  )
ON CONFLICT (feature_key) DO NOTHING;
