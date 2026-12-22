-- 1. Private flashcards and memory tricks: every student sees and changes only their own.
-- 2. A shared cache of generated lessons, so the same topic is not paid for once per student.
-- 3. Lockie speaks English slang with emojis (still editable in Admin > Lockie persona).
-- 4. Quiz answers held in guide_sessions.state can no longer be read directly by a signed-in browser.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.student_study_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  topic_title text NOT NULL DEFAULT '' CHECK (char_length(topic_title) <= 160),
  kind text NOT NULL CHECK (kind IN ('flashcard', 'trick')),
  front text NOT NULL CHECK (char_length(front) BETWEEN 1 AND 500),
  back text NOT NULL CHECK (char_length(back) BETWEEN 1 AND 1600),
  fingerprint text NOT NULL CHECK (char_length(fingerprint) = 32),
  box smallint NOT NULL DEFAULT 1 CHECK (box BETWEEN 1 AND 5),
  next_review_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, fingerprint)
);
CREATE INDEX IF NOT EXISTS student_study_cards_due_idx
  ON public.student_study_cards (user_id, next_review_at);

ALTER TABLE public.student_study_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_study_cards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_study_cards TO authenticated;
GRANT ALL ON public.student_study_cards TO service_role;
DROP POLICY IF EXISTS student_study_cards_owner_only ON public.student_study_cards;
CREATE POLICY student_study_cards_owner_only ON public.student_study_cards
  FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE TABLE IF NOT EXISTS public.guide_lesson_cache (
  cache_key text PRIMARY KEY CHECK (char_length(cache_key) = 64),
  subject_id uuid REFERENCES public.subjects(id) ON DELETE CASCADE,
  topic_id uuid REFERENCES public.topics(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (char_length(kind) BETWEEN 1 AND 40),
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 60000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guide_lesson_cache_topic_idx ON public.guide_lesson_cache (topic_id);

ALTER TABLE public.guide_lesson_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_lesson_cache FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guide_lesson_cache TO service_role;
DROP POLICY IF EXISTS guide_lesson_cache_no_client_access ON public.guide_lesson_cache;
CREATE POLICY guide_lesson_cache_no_client_access ON public.guide_lesson_cache
  FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

UPDATE public.guide_persona_versions
SET tone_dial = 'hype', emoji_level = 'expressive', hinglish_enabled = false,
    style_instructions = 'Funny Gen-Z study bestie. Tiny steps, everyday examples, light roasting of mistakes, never of the student. Facts and formulas stay exact.'
WHERE is_active AND created_by = 'system-seed';

-- The app reads sessions on the server only; students keep the right to delete their own.
REVOKE SELECT ON public.guide_sessions FROM authenticated;
GRANT SELECT (id, user_id, subject_id, status, current_stage, last_activity_at, started_at, expires_at)
  ON public.guide_sessions TO authenticated;
REVOKE SELECT ON public.guide_session_turns FROM authenticated;
GRANT SELECT (id, session_id, user_id, speaker, stage, content, turn_index, created_at)
  ON public.guide_session_turns TO authenticated;
