-- Stage 2: Lockie Session State Machine & 90-day Retention

CREATE TABLE IF NOT EXISTS public.guide_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_id uuid REFERENCES public.exam_events(id) ON DELETE SET NULL,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  exam_type text NOT NULL DEFAULT 'general' CHECK (exam_type IN ('mid_sem', 'end_sem', 'general')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused_for_day', 'completed', 'abandoned')),
  current_stage text NOT NULL DEFAULT 'exam_select' CHECK (
    current_stage IN (
      'exam_select',
      'scope_select',
      'confidence_check',
      'learn',
      'topic_mastery_check',
      'topic_complete',
      'chapter_test',
      'completed'
    )
  ),
  current_chapter_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  current_topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  confidence_path text CHECK (confidence_path IN ('new', 'know_a_bit', 'got_this')),
  session_day integer NOT NULL DEFAULT 1 CHECK (session_day >= 1),
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  plan_id uuid REFERENCES public.study_plans(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guide_sessions_user_active_idx
  ON public.guide_sessions (user_id, status, last_activity_at DESC);

CREATE INDEX IF NOT EXISTS guide_sessions_expires_idx
  ON public.guide_sessions (expires_at);

CREATE TABLE IF NOT EXISTS public.guide_session_turns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.guide_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  speaker text NOT NULL CHECK (speaker IN ('lockie', 'student')),
  stage text NOT NULL,
  content text NOT NULL CHECK (char_length(content) <= 12000),
  cards jsonb NOT NULL DEFAULT '[]'::jsonb,
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  chips jsonb NOT NULL DEFAULT '[]'::jsonb,
  lockie_state text NOT NULL DEFAULT 'talking',
  turn_index integer NOT NULL CHECK (turn_index >= 0),
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, turn_index),
  UNIQUE (user_id, request_id)
);

CREATE INDEX IF NOT EXISTS guide_session_turns_idx
  ON public.guide_session_turns (session_id, turn_index ASC);

ALTER TABLE public.guide_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.guide_sessions TO authenticated;
GRANT ALL ON public.guide_sessions TO service_role;
CREATE POLICY guide_sessions_owner_read
  ON public.guide_sessions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY guide_sessions_owner_delete
  ON public.guide_sessions FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.guide_session_turns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_session_turns FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.guide_session_turns TO authenticated;
GRANT ALL ON public.guide_session_turns TO service_role;
CREATE POLICY guide_session_turns_owner_read
  ON public.guide_session_turns FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY guide_session_turns_owner_delete
  ON public.guide_session_turns FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

INSERT INTO public.feature_gates (feature_key, tier, daily_limit, free_trial_credits, enabled, title, description)
VALUES (
  'guide_session',
  'free',
  2,
  0,
  true,
  'Lockie Study Sessions',
  'Guided, source-grounded exam-preparation sessions with Lockie.'
)
ON CONFLICT (feature_key) DO NOTHING;
