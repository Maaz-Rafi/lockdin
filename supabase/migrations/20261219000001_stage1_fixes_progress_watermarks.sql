-- Stage 1: Entitlement fix + Feature gate seeds, Canonical Chapter Progress & Readiness,
-- Revised Brand-Only Download Watermarks, and Default Downloadable Resources.

-- 1. Seed missing Guide Mode feature gates
INSERT INTO public.feature_gates (feature_key, tier, daily_limit, free_trial_credits, enabled, title, description)
VALUES
  ('explain_this', 'premium', 25, 3, true, 'Slide-by-slide explanations', 'ELI5, exam-answer, and case-style explanations grounded in your slides.'),
  ('concept_notes', 'premium', 15, 2, true, 'Topic Concept Notes', 'Structured revision notes with verified slide/page citations.'),
  ('likely_questions', 'premium', 15, 2, true, 'Likely Exam Questions', 'Question-bank and syllabus-grounded likely exam questions.'),
  ('quiz_generation', 'premium', 15, 2, true, 'AI Topic Quiz Generation', 'On-demand AI quiz generation when bank questions are exhausted.'),
  ('guide_session', 'free', 2, 0, true, 'Daily Lockie Sessions', 'Guided interactive exam-preparation sessions with Lockie.'),
  ('sample_paper', 'premium', 5, 1, true, 'Timed Sample Papers', 'Exam-style timed sample papers with topic breakdown and remediation.'),
  ('last_points', 'premium', 20, 2, true, 'Last Points Final Revision', 'Concise one-line definitions, formulas, and exam traps per topic.')
ON CONFLICT (feature_key) DO NOTHING;

-- 2. Fix PL/pgSQL FOUND bug in consume_feature_entitlement
CREATE OR REPLACE FUNCTION public.consume_feature_entitlement(
  p_user uuid,
  p_feature text,
  p_request_id text,
  p_use_trial boolean,
  p_daily_limit integer,
  p_trial_limit integer,
  p_usage_date_ist date
)
RETURNS TABLE (
  allowed boolean,
  reason text,
  usage_kind text,
  daily_used integer,
  trial_used integer,
  deduplicated boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing public.feature_usage_ledger%ROWTYPE;
  v_daily integer := 0;
  v_trial integer := 0;
  v_kind text := CASE WHEN p_use_trial THEN 'free_trial' ELSE 'daily' END;
BEGIN
  IF p_user IS NULL OR p_feature IS NULL OR char_length(coalesce(p_request_id, '')) = 0 THEN
    RETURN QUERY SELECT false, 'invalid_request'::text, v_kind, 0, 0, false;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_user::text || ':' || p_feature));

  SELECT * INTO v_existing
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature AND request_id = p_request_id
  LIMIT 1;

  SELECT count(*)::integer INTO v_daily
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature
    AND usage_date_ist = p_usage_date_ist AND usage_kind = 'daily';

  SELECT count(*)::integer INTO v_trial
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature
    AND usage_kind = 'free_trial';

  -- Check v_existing.id IS NOT NULL (NOT PostgreSQL FOUND, which gets overwritten by SELECT count(*))
  IF v_existing.id IS NOT NULL THEN
    RETURN QUERY SELECT true, 'allowed'::text, v_existing.usage_kind, v_daily, v_trial, true;
    RETURN;
  END IF;

  IF p_use_trial THEN
    IF p_trial_limit IS NULL OR p_trial_limit <= 0 OR v_trial >= p_trial_limit THEN
      RETURN QUERY SELECT false, 'trial_exhausted'::text, 'free_trial'::text, v_daily, v_trial, false;
      RETURN;
    END IF;
  END IF;

  IF p_daily_limit IS NOT NULL AND v_daily >= p_daily_limit THEN
    RETURN QUERY SELECT false, 'daily_limit_reached'::text, v_kind, v_daily, v_trial, false;
    RETURN;
  END IF;

  INSERT INTO public.feature_usage_ledger (
    user_id, feature_key, usage_date_ist, request_id, usage_kind, credits_used
  ) VALUES (
    p_user, p_feature, p_usage_date_ist, p_request_id, v_kind, 1
  );

  IF p_use_trial THEN
    v_trial := v_trial + 1;
  ELSE
    v_daily := v_daily + 1;
  END IF;

  RETURN QUERY SELECT true, 'allowed'::text, v_kind, v_daily, v_trial, false;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_feature_entitlement(uuid, text, text, boolean, integer, integer, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_feature_entitlement(uuid, text, text, boolean, integer, integer, date) TO service_role;

-- 3. Canonical Chapter Progress & Readiness Separation
ALTER TABLE public.student_chapter_progress
  ADD COLUMN IF NOT EXISTS manually_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS completed_by_source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

UPDATE public.student_chapter_progress
SET manually_completed = true
WHERE manually_completed IS DISTINCT FROM true;

CREATE OR REPLACE FUNCTION public.canonical_chapter_progress(
  p_student uuid,
  p_subject_id uuid DEFAULT NULL
)
RETURNS TABLE (
  subject_id uuid,
  chapter_id uuid,
  manually_completed boolean,
  required_topics_count integer,
  locked_topics_count integer,
  topics_all_locked boolean,
  chapter_completed boolean,
  weight_total numeric,
  weighted_mastery_sum numeric,
  assessed_topics_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH chapter_rows AS (
    SELECT u.id AS chapter_id, u.subject_id
    FROM public.units u
    JOIN public.subjects s ON s.id = u.subject_id
    WHERE u.status = 'published'
      AND s.status = 'published'
      AND (p_subject_id IS NULL OR u.subject_id = p_subject_id)
  ),
  topic_rows AS (
    SELECT
      t.id AS topic_id,
      t.unit_id AS chapter_id,
      GREATEST(0.1, COALESCE(t.exam_weightage, 1.0)) AS weight,
      (
        COALESCE(tm.mastery_score, 0) >= 80
        OR EXISTS (
          SELECT 1 FROM public.student_topic_progress stp
          WHERE stp.student_id = p_student AND stp.topic_id = t.id
        )
      ) AS is_locked,
      CASE
        WHEN tm.topic_id IS NOT NULL THEN COALESCE(tm.mastery_score, 0)
        WHEN EXISTS (
          SELECT 1 FROM public.student_topic_progress stp
          WHERE stp.student_id = p_student AND stp.topic_id = t.id
        ) THEN 100
        ELSE NULL
      END AS effective_mastery
    FROM public.topics t
    LEFT JOIN public.topic_mastery tm
      ON tm.topic_id = t.id AND tm.user_id = p_student
    WHERE t.unit_id IS NOT NULL
      AND t.status IN ('approved', 'published')
      AND COALESCE(t.chapter_coverage, false) = false
  )
  SELECT
    c.subject_id,
    c.chapter_id,
    COALESCE(scp.manually_completed, false) AS manually_completed,
    COUNT(tr.topic_id)::integer AS required_topics_count,
    COUNT(tr.topic_id) FILTER (WHERE tr.is_locked)::integer AS locked_topics_count,
    -- Never trigger SQL vacuous truth when a chapter has 0 required topics
    (COUNT(tr.topic_id) > 0 AND COUNT(tr.topic_id) FILTER (WHERE tr.is_locked) = COUNT(tr.topic_id)) AS topics_all_locked,
    (
      COALESCE(scp.manually_completed, false)
      OR (COUNT(tr.topic_id) > 0 AND COUNT(tr.topic_id) FILTER (WHERE tr.is_locked) = COUNT(tr.topic_id))
    ) AS chapter_completed,
    COALESCE(SUM(tr.weight) FILTER (WHERE tr.effective_mastery IS NOT NULL), 0)::numeric AS weight_total,
    COALESCE(SUM(tr.weight * tr.effective_mastery) FILTER (WHERE tr.effective_mastery IS NOT NULL), 0)::numeric AS weighted_mastery_sum,
    COUNT(tr.topic_id) FILTER (WHERE tr.effective_mastery IS NOT NULL)::integer AS assessed_topics_count
  FROM chapter_rows c
  LEFT JOIN public.student_chapter_progress scp
    ON scp.chapter_id = c.chapter_id AND scp.student_id = p_student
  LEFT JOIN topic_rows tr
    ON tr.chapter_id = c.chapter_id
  GROUP BY c.subject_id, c.chapter_id, scp.manually_completed;
$$;

REVOKE ALL ON FUNCTION public.canonical_chapter_progress(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.canonical_chapter_progress(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.semester_focus(
  p_student uuid,
  p_semester integer
)
RETURNS TABLE(completed bigint, total bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH eligible_subjects AS (
    SELECT DISTINCT s.id AS subject_id
    FROM public.subjects s
    LEFT JOIN public.semester_subjects ss ON ss.subject_id = s.id
    LEFT JOIN public.academic_semesters sem ON sem.id = ss.semester_id AND sem.status = 'published'
    WHERE s.status = 'published'
      AND (
        s.semester = p_semester
        OR sem.semester_number = p_semester
      )
  )
  SELECT
    COUNT(*) FILTER (WHERE cp.chapter_completed)::bigint AS completed,
    COUNT(*)::bigint AS total
  FROM public.canonical_chapter_progress(p_student, NULL) cp
  JOIN eligible_subjects es ON es.subject_id = cp.subject_id;
$$;

REVOKE ALL ON FUNCTION public.semester_focus(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.semester_focus(uuid, integer) TO service_role;

-- 4. Revised Watermark & Default Download Policy
ALTER TABLE public.resources
  ADD COLUMN IF NOT EXISTS download_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS watermark_version text NOT NULL DEFAULT 'brand-v2';

-- Per approved design decision: migrate existing published non-link files to downloadable by default
UPDATE public.resources
SET download_enabled = true
WHERE file_kind <> 'link'
  AND download_enabled IS DISTINCT FROM true;

-- Brand-only watermark cache index (shared per source version/checksum/format, no student PII)
CREATE TABLE IF NOT EXISTS public.brand_watermark_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id text NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.resource_versions(id) ON DELETE CASCADE,
  source_checksum text NOT NULL,
  file_format text NOT NULL,
  watermark_version text NOT NULL DEFAULT 'brand-v2',
  object_path text NOT NULL,
  file_size integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (resource_id, version_id, source_checksum, file_format, watermark_version)
);

ALTER TABLE public.brand_watermark_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brand_watermark_cache FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.brand_watermark_cache TO service_role;
CREATE POLICY brand_watermark_cache_no_client_access
  ON public.brand_watermark_cache FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);
