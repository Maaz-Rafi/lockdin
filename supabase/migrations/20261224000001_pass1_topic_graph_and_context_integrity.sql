-- LOCKIE AI TUTOR ENGINE — PASS 1, STAGE 1 & 2 MIGRATION
-- Safe, idempotent, non-destructive. Do NOT apply to Production until approved.

-- 1. Quarantine known contaminated accounting topics under Business Mathematics (BBA102)
UPDATE public.topics t
SET status = 'archived'
WHERE lower(t.name) IN ('journal entries', 'trial balance rectification', 'accounting equation')
  AND (
    EXISTS (
      SELECT 1
      FROM public.units u
      JOIN public.subjects s ON s.id = u.subject_id
      WHERE u.id = t.unit_id
        AND (lower(s.code) = 'bba102' OR lower(s.name) LIKE '%business math%')
    )
    OR EXISTS (
      SELECT 1
      FROM public.subjects s
      WHERE s.id = t.subject_id
        AND (lower(s.code) = 'bba102' OR lower(s.name) LIKE '%business math%')
    )
  );

-- 2. Add topic extraction provenance columns where absent
ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS source_hash text,
  ADD COLUMN IF NOT EXISTS source_resource_id text,
  ADD COLUMN IF NOT EXISTS extraction_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS confidence_score numeric(4,3),
  ADD COLUMN IF NOT EXISTS generation_job_id uuid;

-- 3. Enforce topic -> unit -> subject integrity at DB level
CREATE OR REPLACE FUNCTION lockdin_private.enforce_topic_unit_subject()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_unit_subject uuid;
  v_topic_subject uuid;
BEGIN
  IF NEW.unit_id IS NOT NULL THEN
    SELECT subject_id INTO v_unit_subject
    FROM public.units
    WHERE id = NEW.unit_id;

    IF v_unit_subject IS NULL THEN
      RAISE EXCEPTION 'Topic unit_id % does not exist', NEW.unit_id;
    END IF;

    -- If public.topics has a subject_id column, verify it matches units.subject_id
    BEGIN
      v_topic_subject := (to_jsonb(NEW) ->> 'subject_id')::uuid;
    EXCEPTION WHEN OTHERS THEN
      v_topic_subject := NULL;
    END;

    IF v_topic_subject IS NOT NULL AND v_topic_subject <> v_unit_subject THEN
      RAISE EXCEPTION 'Topic subject_id (%) does not match chapter unit subject_id (%)', v_topic_subject, v_unit_subject;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_topic_unit_subject ON public.topics;
CREATE TRIGGER trg_enforce_topic_unit_subject
  BEFORE INSERT OR UPDATE ON public.topics
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.enforce_topic_unit_subject();

-- 4. Private session-scoped provisional topic outlines (never visible to other students)
CREATE TABLE IF NOT EXISTS public.guide_session_provisional_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.guide_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  chapter_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  order_index integer NOT NULL DEFAULT 0,
  title text NOT NULL,
  learning_objective text,
  source_resource_ids text[] NOT NULL DEFAULT '{}',
  is_provisional boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_provisional_topics_session_chapter
  ON public.guide_session_provisional_topics (session_id, chapter_id, order_index);

ALTER TABLE public.guide_session_provisional_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "provisional_topics_owner_select" ON public.guide_session_provisional_topics;
CREATE POLICY "provisional_topics_owner_select"
  ON public.guide_session_provisional_topics FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "provisional_topics_owner_insert" ON public.guide_session_provisional_topics;
CREATE POLICY "provisional_topics_owner_insert"
  ON public.guide_session_provisional_topics FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "provisional_topics_owner_delete" ON public.guide_session_provisional_topics;
CREATE POLICY "provisional_topics_owner_delete"
  ON public.guide_session_provisional_topics FOR DELETE
  USING (auth.uid() = user_id);

-- 5. Per-student asked-question ledger (zero repeats per session + 30-day recency window)
CREATE TABLE IF NOT EXISTS public.guide_asked_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.guide_sessions(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL,
  chapter_id uuid,
  topic_id text,
  question_id text,
  question_fingerprint text NOT NULL,
  asked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, question_fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_asked_questions_user_recent
  ON public.guide_asked_questions (user_id, subject_id, chapter_id, asked_at DESC);

ALTER TABLE public.guide_asked_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "asked_questions_owner_select" ON public.guide_asked_questions;
CREATE POLICY "asked_questions_owner_select"
  ON public.guide_asked_questions FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "asked_questions_owner_insert" ON public.guide_asked_questions;
CREATE POLICY "asked_questions_owner_insert"
  ON public.guide_asked_questions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 6. Structured chapter/topic/session columns on activity_log (non-destructive)
ALTER TABLE public.activity_log
  ADD COLUMN IF NOT EXISTS subject_id uuid,
  ADD COLUMN IF NOT EXISTS chapter_id uuid,
  ADD COLUMN IF NOT EXISTS topic_id text,
  ADD COLUMN IF NOT EXISTS session_id uuid;

CREATE INDEX IF NOT EXISTS idx_activity_log_chapter_topic
  ON public.activity_log (subject_id, chapter_id, topic_id, created_at DESC)
  WHERE chapter_id IS NOT NULL;
