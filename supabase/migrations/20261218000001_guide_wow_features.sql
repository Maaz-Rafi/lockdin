-- Guide Mode Phase 3: Wow Features
-- Teach-Back Mode, Mistake Notebook, Privacy-First Batch Insights,
-- Opt-In Study Nudges, and Full Lockie Avatar Admin Controls & Storage.

-- 1. Teach-Back Mode
CREATE TABLE IF NOT EXISTS public.teachback_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  assessment_summary jsonb,
  previous_mastery numeric(5,2) NOT NULL DEFAULT 0,
  resulting_mastery numeric(5,2),
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS teachback_sessions_user_topic_idx
  ON public.teachback_sessions (user_id, topic_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.teachback_turns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.teachback_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  speaker text NOT NULL CHECK (speaker IN ('lockie', 'student')),
  message_content text NOT NULL CHECK (char_length(message_content) <= 8000),
  safe_summary text NOT NULL DEFAULT '' CHECK (char_length(safe_summary) <= 120),
  turn_index integer NOT NULL CHECK (turn_index >= 0),
  request_id text,
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, turn_index),
  UNIQUE (user_id, request_id)
);

-- 2. Mistake Notebook
CREATE TABLE IF NOT EXISTS public.mistake_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  question_id text,
  source_kind text NOT NULL DEFAULT 'quiz_arena' CHECK (source_kind IN ('quiz_arena', 'battle_arena', 'teachback', 'other')),
  source_ref text NOT NULL DEFAULT '',
  source_reference jsonb NOT NULL DEFAULT '{}'::jsonb,
  original_question text NOT NULL DEFAULT '',
  incorrect_answer text NOT NULL DEFAULT '',
  misconception_summary text NOT NULL,
  correct_concept_summary text NOT NULL,
  first_missed_at timestamptz NOT NULL DEFAULT now(),
  last_reviewed_at timestamptz,
  next_review_at timestamptz NOT NULL DEFAULT now(),
  interval_days integer NOT NULL DEFAULT 1 CHECK (interval_days >= 1),
  repetition_count integer NOT NULL DEFAULT 0 CHECK (repetition_count >= 0),
  ease_factor numeric(4,2) NOT NULL DEFAULT 2.30,
  status text NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'scheduled', 'mastered', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source_kind, source_ref)
);

CREATE INDEX IF NOT EXISTS mistake_items_user_due_idx
  ON public.mistake_items (user_id, status, next_review_at);

CREATE TABLE IF NOT EXISTS public.mistake_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mistake_item_id uuid NOT NULL REFERENCES public.mistake_items(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  outcome text NOT NULL CHECK (outcome IN ('again', 'difficult', 'understood', 'easy')),
  next_interval_days integer NOT NULL CHECK (next_interval_days >= 1),
  short_feedback text NOT NULL DEFAULT '',
  request_id text,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);

-- 3. Opt-In Personal Study Nudges
CREATE TABLE IF NOT EXISTS public.guide_notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  opted_in boolean NOT NULL DEFAULT false,
  in_app_enabled boolean NOT NULL DEFAULT true,
  browser_push_enabled boolean NOT NULL DEFAULT false,
  quiet_start_ist integer NOT NULL DEFAULT 22 CHECK (quiet_start_ist BETWEEN 0 AND 23),
  quiet_end_ist integer NOT NULL DEFAULT 7 CHECK (quiet_end_ist BETWEEN 0 AND 23),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.guide_nudge_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  nudge_key text NOT NULL,
  delivery_date_ist text NOT NULL,
  nudge_type text NOT NULL CHECK (nudge_type IN ('plan_reminder', 'exam_approaching', 'mistakes_due')),
  title text NOT NULL,
  body text NOT NULL,
  action_href text NOT NULL DEFAULT '/guide',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'shown', 'dismissed', 'snoozed')),
  snooze_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, nudge_key, delivery_date_ist)
);

-- 4. Lockie Avatar Admin Settings, Versions & Storage
CREATE TABLE IF NOT EXISTS public.guide_avatar_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton = true),
  enabled boolean NOT NULL DEFAULT true,
  motion_intensity text NOT NULL DEFAULT 'normal' CHECK (motion_intensity IN ('off', 'low', 'normal')),
  teaser_enabled boolean NOT NULL DEFAULT false,
  active_manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.guide_avatar_settings (singleton, enabled, motion_intensity, teaser_enabled)
VALUES (true, true, 'normal', false)
ON CONFLICT (singleton) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.guide_avatar_asset_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  state_key text NOT NULL,
  storage_path text NOT NULL,
  public_url text NOT NULL,
  mime_type text NOT NULL,
  file_size integer NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  uploaded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.guide_avatar_manifest_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL,
  manifest jsonb NOT NULL,
  enabled boolean NOT NULL,
  motion_intensity text NOT NULL,
  published_by text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('lockie-avatars', 'lockie-avatars', true, 524288, ARRAY['image/webp'])
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'lockie_avatars_public_read'
  ) THEN
    CREATE POLICY lockie_avatars_public_read
      ON storage.objects FOR SELECT TO public
      USING (bucket_id = 'lockie-avatars');
  END IF;
END $$;

-- 5. RLS Policies (Strict Fail-Closed)
ALTER TABLE public.teachback_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teachback_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.teachback_sessions TO authenticated;
GRANT ALL ON public.teachback_sessions TO service_role;
CREATE POLICY teachback_sessions_owner_read
  ON public.teachback_sessions FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.teachback_turns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.teachback_turns FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.teachback_turns TO authenticated;
GRANT ALL ON public.teachback_turns TO service_role;
CREATE POLICY teachback_turns_owner_read
  ON public.teachback_turns FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.mistake_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mistake_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mistake_items TO authenticated;
GRANT ALL ON public.mistake_items TO service_role;
CREATE POLICY mistake_items_owner_read
  ON public.mistake_items FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.mistake_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mistake_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mistake_reviews TO authenticated;
GRANT ALL ON public.mistake_reviews TO service_role;
CREATE POLICY mistake_reviews_owner_read
  ON public.mistake_reviews FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.guide_notification_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_notification_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_notification_preferences TO authenticated;
GRANT ALL ON public.guide_notification_preferences TO service_role;
CREATE POLICY guide_notif_prefs_owner_read
  ON public.guide_notification_preferences FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.guide_nudge_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_nudge_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_nudge_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_nudge_deliveries TO authenticated;
GRANT ALL ON public.guide_nudge_deliveries TO service_role;
CREATE POLICY guide_nudge_deliveries_owner_read
  ON public.guide_nudge_deliveries FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.guide_avatar_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_avatar_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_avatar_settings TO anon, authenticated;
GRANT ALL ON public.guide_avatar_settings TO service_role;
CREATE POLICY guide_avatar_settings_public_read
  ON public.guide_avatar_settings FOR SELECT TO anon, authenticated
  USING (true);

ALTER TABLE public.guide_avatar_asset_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_avatar_asset_versions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guide_avatar_asset_versions TO service_role;

ALTER TABLE public.guide_avatar_manifest_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_avatar_manifest_versions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guide_avatar_manifest_versions TO service_role;

-- 6. Server-side Privacy-First Batch Insights Function (k >= 10 enforced)
CREATE OR REPLACE FUNCTION public.guide_batch_insights(
  p_days integer DEFAULT 7,
  p_subject_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_days integer := GREATEST(1, LEAST(COALESCE(p_days, 7), 90));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_cohort_size integer := 0;
  v_suppressed_count integer := 0;
  v_topics jsonb := '[]'::jsonb;
BEGIN
  SELECT COUNT(DISTINCT a.user_id)::integer
  INTO v_cohort_size
  FROM public.activity_log a
  JOIN public.profiles p ON p.id = a.user_id
  WHERE a.created_at >= v_since
    AND p.status = 'approved';

  IF v_cohort_size < 10 THEN
    RETURN jsonb_build_object(
      'cohortSize', v_cohort_size,
      'thresholdMet', false,
      'minThreshold', 10,
      'suppressedCount', 0,
      'topics', '[]'::jsonb
    );
  END IF;

  WITH topic_agg AS (
    SELECT
      t.id AS topic_id,
      t.name AS topic_name,
      COUNT(DISTINCT tm.user_id)::integer AS student_count,
      ROUND(AVG(tm.mastery_score)::numeric, 0)::integer AS avg_mastery
    FROM public.topic_mastery tm
    JOIN public.topics t ON t.id = tm.topic_id
    JOIN public.profiles p ON p.id = tm.user_id
    WHERE tm.last_assessed_at >= v_since
      AND p.status = 'approved'
      AND t.status IN ('approved', 'published')
      AND (p_subject_id IS NULL OR t.subject_id = p_subject_id)
    GROUP BY t.id, t.name
  )
  SELECT
    COUNT(*) FILTER (WHERE student_count < 10)::integer,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'topicId', topic_id,
          'topicName', topic_name,
          'studentCountBucket', (student_count / 5) * 5,
          'avgMastery', avg_mastery
        )
        ORDER BY student_count DESC, avg_mastery ASC
      ) FILTER (WHERE student_count >= 10),
      '[]'::jsonb
    )
  INTO v_suppressed_count, v_topics
  FROM topic_agg;

  RETURN jsonb_build_object(
    'cohortSize', v_cohort_size,
    'thresholdMet', true,
    'minThreshold', 10,
    'suppressedCount', COALESCE(v_suppressed_count, 0),
    'topics', COALESCE(v_topics, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.guide_batch_insights(integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guide_batch_insights(integer, uuid) TO service_role;
