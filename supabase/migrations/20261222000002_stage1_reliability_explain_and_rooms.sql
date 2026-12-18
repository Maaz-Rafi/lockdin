-- Stage 1 Migration:
-- 1. Authoritative per-student Continue Learning record (student_last_activity)
-- 2. Group battle Realtime trigger guard & SECURITY DEFINER receive helper
-- 3. Monthly free allowance on feature_gates + atomic monthly/refund RPCs (Asia/Kolkata)
-- 4. Progressive map-reduce fields on guide_document_explanations & guide_generation_jobs

-- 1. Authoritative Last Activity per Student
CREATE TABLE IF NOT EXISTS public.student_last_activity (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  activity_type text NOT NULL CHECK (activity_type IN ('document', 'guide_concept', 'quiz', 'session')),
  resource_id text,
  session_id uuid,
  subject_id uuid,
  chapter_id uuid,
  topic_id uuid,
  page_number integer CHECK (page_number IS NULL OR page_number > 0),
  step_key text,
  title text NOT NULL DEFAULT '',
  subtitle text NOT NULL DEFAULT '',
  href text NOT NULL CHECK (href LIKE '/%'),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS student_last_activity_updated_idx
  ON public.student_last_activity (updated_at DESC);

ALTER TABLE public.student_last_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_last_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.student_last_activity TO authenticated;
GRANT ALL ON public.student_last_activity TO service_role;

DROP POLICY IF EXISTS student_last_activity_select_own ON public.student_last_activity;
CREATE POLICY student_last_activity_select_own
  ON public.student_last_activity FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS student_last_activity_insert_own ON public.student_last_activity;
CREATE POLICY student_last_activity_insert_own
  ON public.student_last_activity FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS student_last_activity_update_own ON public.student_last_activity;
CREATE POLICY student_last_activity_update_own
  ON public.student_last_activity FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 2. Group Battle Signal & Realtime RLS Reliability
CREATE OR REPLACE FUNCTION lockdin_private.group_battle_signal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room uuid;
BEGIN
  v_room := CASE
    WHEN TG_TABLE_NAME = 'group_battle_rooms' THEN coalesce(NEW.id, OLD.id)
    ELSE coalesce(NEW.room_id, OLD.room_id)
  END;
  IF v_room IS NOT NULL
     AND to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL
     AND EXISTS (SELECT 1 FROM pg_inherits WHERE inhparent = to_regclass('realtime.messages')) THEN
    BEGIN
      PERFORM realtime.send(
        jsonb_build_object('roomId', v_room),
        'changed',
        'group_battle:' || v_room::text,
        true
      );
    EXCEPTION WHEN OTHERS THEN
      -- Realtime partition/broadcast issues must never abort transactional room mutations
      NULL;
    END;
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION lockdin_private.group_battle_receive(p_topic text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(p_topic, '') LIKE 'group_battle:%'
    AND EXISTS (
      SELECT 1
      FROM public.group_battle_participants p
      WHERE p.room_id::text = substring(coalesce(p_topic, '') FROM '^group_battle:([0-9a-f-]{36})$')
        AND p.user_id = (SELECT auth.uid())
    );
$$;

REVOKE ALL ON FUNCTION lockdin_private.group_battle_receive(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.group_battle_receive(text) TO authenticated, service_role;

DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS group_battle_receive ON realtime.messages;
    CREATE POLICY group_battle_receive ON realtime.messages
      FOR SELECT TO authenticated
      USING (
        coalesce(realtime.topic(), '') LIKE 'group_battle:%'
        AND lockdin_private.group_battle_receive(realtime.topic())
      );

    DROP POLICY IF EXISTS group_battle_anon_guard ON realtime.messages;
    CREATE POLICY group_battle_anon_guard ON realtime.messages
      AS RESTRICTIVE FOR ALL TO anon
      USING (coalesce(realtime.topic(), '') NOT LIKE 'group_battle:%')
      WITH CHECK (coalesce(realtime.topic(), '') NOT LIKE 'group_battle:%');

    DROP POLICY IF EXISTS group_battle_publish_guard ON realtime.messages;
    CREATE POLICY group_battle_publish_guard ON realtime.messages
      AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK (coalesce(realtime.topic(), '') NOT LIKE 'group_battle:%');
  END IF;
END $$;

-- 3. Monthly Free Quota on feature_gates & Atomic Consume/Refund (Asia/Kolkata)
ALTER TABLE public.feature_gates
  ADD COLUMN IF NOT EXISTS monthly_free_limit integer NOT NULL DEFAULT 0 CHECK (monthly_free_limit >= 0);

UPDATE public.feature_gates
SET monthly_free_limit = 1
WHERE feature_key = 'explain_this';

DO $$
DECLARE v_cname text;
BEGIN
  SELECT conname INTO v_cname
  FROM pg_constraint
  WHERE conrelid = 'public.feature_usage_ledger'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%usage_kind%'
  LIMIT 1;
  IF v_cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.feature_usage_ledger DROP CONSTRAINT %I', v_cname);
  END IF;
END $$;

ALTER TABLE public.feature_usage_ledger
  ADD CONSTRAINT feature_usage_ledger_usage_kind_check
  CHECK (usage_kind IN ('daily', 'free_trial', 'monthly_free'));

CREATE INDEX IF NOT EXISTS feature_usage_ledger_monthly_idx
  ON public.feature_usage_ledger (user_id, feature_key, usage_kind, usage_date_ist);

CREATE OR REPLACE FUNCTION public.consume_feature_entitlement_v2(
  p_user uuid,
  p_feature text,
  p_request_id text,
  p_use_trial boolean,
  p_use_monthly_free boolean,
  p_daily_limit integer,
  p_trial_limit integer,
  p_monthly_free_limit integer,
  p_usage_date_ist date DEFAULT NULL
)
RETURNS TABLE (
  allowed boolean,
  reason text,
  usage_kind text,
  daily_used integer,
  trial_used integer,
  monthly_used integer,
  deduplicated boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing public.feature_usage_ledger%ROWTYPE;
  v_ist_today date := coalesce(p_usage_date_ist, (now() AT TIME ZONE 'Asia/Kolkata')::date);
  v_month_start date := date_trunc('month', coalesce(p_usage_date_ist, (now() AT TIME ZONE 'Asia/Kolkata')::date))::date;
  v_month_end date := (date_trunc('month', coalesce(p_usage_date_ist, (now() AT TIME ZONE 'Asia/Kolkata')::date)) + interval '1 month')::date;
  v_daily integer := 0;
  v_trial integer := 0;
  v_monthly integer := 0;
  v_kind text := CASE
    WHEN p_use_monthly_free THEN 'monthly_free'
    WHEN p_use_trial THEN 'free_trial'
    ELSE 'daily'
  END;
BEGIN
  IF p_user IS NULL OR p_feature IS NULL OR char_length(coalesce(p_request_id, '')) = 0 THEN
    RETURN QUERY SELECT false, 'invalid_request'::text, v_kind, 0, 0, 0, false;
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
    AND usage_date_ist = v_ist_today AND usage_kind = 'daily';

  SELECT count(*)::integer INTO v_trial
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature
    AND usage_kind = 'free_trial';

  SELECT count(*)::integer INTO v_monthly
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature
    AND usage_kind = 'monthly_free'
    AND usage_date_ist >= v_month_start
    AND usage_date_ist < v_month_end;

  IF v_existing.id IS NOT NULL THEN
    RETURN QUERY SELECT true, 'allowed'::text, v_existing.usage_kind, v_daily, v_trial, v_monthly, true;
    RETURN;
  END IF;

  IF p_use_monthly_free THEN
    IF p_monthly_free_limit IS NULL OR p_monthly_free_limit <= 0 OR v_monthly >= p_monthly_free_limit THEN
      RETURN QUERY SELECT false, 'monthly_free_exhausted'::text, 'monthly_free'::text, v_daily, v_trial, v_monthly, false;
      RETURN;
    END IF;
  ELSIF p_use_trial THEN
    IF p_trial_limit IS NULL OR p_trial_limit <= 0 OR v_trial >= p_trial_limit THEN
      RETURN QUERY SELECT false, 'trial_exhausted'::text, 'free_trial'::text, v_daily, v_trial, v_monthly, false;
      RETURN;
    END IF;
  END IF;

  IF p_daily_limit IS NOT NULL AND NOT p_use_monthly_free AND NOT p_use_trial AND v_daily >= p_daily_limit THEN
    RETURN QUERY SELECT false, 'daily_limit_reached'::text, v_kind, v_daily, v_trial, v_monthly, false;
    RETURN;
  END IF;

  INSERT INTO public.feature_usage_ledger (
    user_id, feature_key, usage_date_ist, request_id, usage_kind, credits_used
  ) VALUES (
    p_user, p_feature, v_ist_today, p_request_id, v_kind, 1
  );

  IF p_use_monthly_free THEN
    v_monthly := v_monthly + 1;
  ELSIF p_use_trial THEN
    v_trial := v_trial + 1;
  ELSE
    v_daily := v_daily + 1;
  END IF;

  RETURN QUERY SELECT true, 'allowed'::text, v_kind, v_daily, v_trial, v_monthly, false;
END;
$$;

CREATE OR REPLACE FUNCTION public.refund_feature_entitlement(
  p_user uuid,
  p_feature text,
  p_request_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_deleted integer := 0;
BEGIN
  IF p_user IS NULL OR p_feature IS NULL OR char_length(coalesce(p_request_id, '')) = 0 THEN
    RETURN false;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(p_user::text || ':' || p_feature));
  DELETE FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature AND request_id = p_request_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_feature_entitlement_v2(uuid, text, text, boolean, boolean, integer, integer, integer, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_feature_entitlement_v2(uuid, text, text, boolean, boolean, integer, integer, integer, date) TO service_role;
REVOKE ALL ON FUNCTION public.refund_feature_entitlement(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_feature_entitlement(uuid, text, text) TO service_role;

-- 4. Map-Reduce Progress Fields for Heavy Documents
DO $$
DECLARE v_cname text;
BEGIN
  SELECT conname INTO v_cname
  FROM pg_constraint
  WHERE conrelid = 'public.guide_document_explanations'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%status%'
  LIMIT 1;
  IF v_cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.guide_document_explanations DROP CONSTRAINT %I', v_cname);
  END IF;
END $$;

ALTER TABLE public.guide_document_explanations
  ADD CONSTRAINT guide_document_explanations_status_check
  CHECK (status IN ('queued', 'processing', 'draft', 'approved', 'rejected', 'failed')),
  ADD COLUMN IF NOT EXISTS total_pages integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS processed_pages integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS error_message text;

DO $$
DECLARE v_cname text;
BEGIN
  SELECT conname INTO v_cname
  FROM pg_constraint
  WHERE conrelid = 'public.guide_generation_jobs'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%job_type%'
  LIMIT 1;
  IF v_cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.guide_generation_jobs DROP CONSTRAINT %I', v_cname);
  END IF;
END $$;

ALTER TABLE public.guide_generation_jobs
  ADD CONSTRAINT guide_generation_jobs_job_type_check
  CHECK (job_type IN ('explanation', 'concept_note', 'exam_questions', 'quiz', 'full_doc_explain'));
