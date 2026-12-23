-- STEP B. Run once, after STEP A showed only the expected rows. It is the three migrations in order, then a summary.
-- The whole file runs as one batch: if any part fails, nothing is changed.
-- The summary at the end must say problems_found = 0 and ai_limit = {"premiumInr": 15}.

-- ===== 20261226000001_study_cards_and_lesson_cache.sql =====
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

-- ===== 20261226000002_fix_feature_entitlement.sql =====
-- consume_feature_entitlement_v2 failed on every call ("column reference usage_kind is ambiguous"):
-- its output columns share names with feature_usage_ledger columns. The app only kept working while
-- the Launch Pass campaign was active, because that path has a fallback. Same function, with column
-- names winning over the output names.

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
#variable_conflict use_column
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

-- The older version had the same fault.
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
#variable_conflict use_column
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

-- ===== 20261227000001_one_ai_limit_per_student.sql =====
-- One AI limit: a rupee amount per student per month (paidControls.premiumInr, INR 15 by default).
-- Admin changes it for everyone in AI management, or for one student in Student usage.
-- Removed: the site-wide daily and monthly caps, the launch-pass and grant caps, the counts per
-- student, the requests-per-minute limits, and the daily limits on Lockie sessions and AI tools.
-- Run this once: running it again clears any daily limits Admin has set since.

CREATE OR REPLACE FUNCTION public.ai_openai_reserve(
  p_student uuid,
  p_owner text,
  p_request uuid,
  p_feature text,
  p_task text,
  p_model text,
  p_kind text,
  p_input integer,
  p_output integer
) RETURNS jsonb
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE cfg jsonb; policy jsonb; period record; price public.ai_gateway_pricing;
  adjustment public.ai_openai_student_allowances; op public.ai_gateway_operations;
  now_at timestamptz; fx numeric; cost numeric; ceiling numeric; reserve jsonb;
  user_limit numeric; user_cost numeric; running integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
 now_at:=clock_timestamp();
 SELECT settings INTO cfg FROM public.ai_gateway_config WHERE singleton;
 policy:=cfg->'paidControls';
 fx:=(cfg->>'fx')::numeric;
 IF policy IS NULL OR fx IS NULL OR p_model NOT IN ('gpt-6-luna','gpt-6.1-terra')
    OR p_kind NOT IN ('primary','repair') OR p_student IS NULL AND p_feature<>'evaluation'
    OR p_student IS NOT NULL AND p_owner<>p_student::text
    OR (cfg->>'pause')::boolean OR coalesce((cfg->'tasks'->p_task->>'enabled')::boolean,true)=false
    OR cfg->'disabledModels' ? p_model
 THEN RETURN jsonb_build_object('error','access'); END IF;
 SELECT * INTO period FROM lockdin_private.ai_openai_period(p_student,now_at);
 IF NOT FOUND THEN RETURN jsonb_build_object('error','access'); END IF;
 SELECT * INTO price FROM public.ai_gateway_pricing WHERE model=p_model AND effective_at<=now_at
   ORDER BY effective_at DESC LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','unpriced'); END IF;
 IF p_input<1 OR p_output<1 THEN RETURN jsonb_build_object('error','size'); END IF;
 cost:=((p_input*price.input_rate+p_output*price.output_rate)/1000000)*fx;
 -- Size guard for one request, so a single oversized call can never eat a student's month.
 ceiling:=CASE WHEN p_model='gpt-6.1-terra' THEN 1.80
   WHEN p_task IN ('quiz','quiz-hard','battle','battle-hard','admin-questions','study-pack','studio','study-basic','flashcards','source-guide') THEN 0.40 ELSE 0.08 END;
 IF cost>ceiling THEN RETURN jsonb_build_object('error','size'); END IF;
 SELECT * INTO op FROM public.ai_gateway_operations WHERE owner=p_owner AND feature=p_feature AND request_id=p_request;
 IF FOUND AND (op.allowance_start IS DISTINCT FROM period.begins OR op.allowance_kind IS DISTINCT FROM period.kind
   OR op.allowance_purchase IS DISTINCT FROM period.purchase)
 THEN RETURN jsonb_build_object('error','duplicate'); END IF;

 IF p_student IS NOT NULL THEN
   adjustment:=lockdin_private.ai_openai_override(p_student,now_at);
   user_limit:=coalesce(adjustment.spend_inr,(policy->>'premiumInr')::numeric,15);
   SELECT coalesce(sum(a.standard_inr),0) INTO user_cost
   FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
   WHERE o.student_id=p_student AND o.allowance_kind=period.kind AND o.allowance_start=period.begins
     AND o.allowance_purchase IS NOT DISTINCT FROM period.purchase
     AND a.model IN ('gpt-6-luna','gpt-6.1-terra')
     AND (a.dispatched_at IS NOT NULL OR a.completed_at IS NULL AND a.lease_until>now_at);
   IF user_cost+cost>user_limit THEN RETURN jsonb_build_object('error','budget'); END IF;
 END IF;

 -- Not a usage limit: only how many calls run at the same moment. The app waits a second and retries.
 SELECT count(*) INTO running FROM public.ai_gateway_attempts a
   WHERE a.completed_at IS NULL AND a.lease_until>now_at;
 IF running>=(cfg->>'maxConcurrent')::integer THEN RETURN jsonb_build_object('error','busy'); END IF;

 reserve:=public.ai_gateway_reserve(p_student,p_owner,p_request,p_feature,p_task,p_model,p_kind,p_input,p_output,false);
 IF reserve ? 'attempt' THEN
   UPDATE public.ai_gateway_attempts SET account_usd=NULL,account_charge_is_free=false,uses_bonus_tokens=false
   WHERE id=(reserve->>'attempt')::uuid
   RETURNING operation_id INTO op.id;
   UPDATE public.ai_gateway_operations SET allowance_kind=period.kind,allowance_start=period.begins,
     allowance_end=period.ends,allowance_purchase=period.purchase,allowance_source='included',
     allowance_revision=adjustment.revision WHERE id=op.id;
 END IF;
 RETURN reserve;
END $$;

CREATE OR REPLACE FUNCTION public.ai_openai_student_usage(p_student uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object(
   'tier', p.kind,
   'resetAt', p.ends,
   'usage', (SELECT jsonb_build_object(
       'study', count(*) FILTER(WHERE o.feature<>'rescue'),
       'rescue', count(*) FILTER(WHERE o.feature='rescue'))
     FROM public.ai_gateway_operations o
     WHERE o.student_id=p_student AND o.allowance_kind=p.kind AND o.allowance_start=p.begins
       AND o.allowance_purchase IS NOT DISTINCT FROM p.purchase AND o.completed_at IS NOT NULL),
   'targets', '{}'::jsonb,
   'spendCapInr', coalesce(a.spend_inr,(c.settings->'paidControls'->>'premiumInr')::numeric,15),
   'spentInr', coalesce((SELECT sum(att.standard_inr)
     FROM public.ai_gateway_attempts att JOIN public.ai_gateway_operations s ON s.id=att.operation_id
     WHERE s.student_id=p_student AND s.allowance_kind=p.kind AND s.allowance_start=p.begins
       AND s.allowance_purchase IS NOT DISTINCT FROM p.purchase
       AND att.model IN ('gpt-6-luna','gpt-6.1-terra')
       AND (att.dispatched_at IS NOT NULL OR att.completed_at IS NULL AND att.lease_until>now())), 0),
   'configuredEnforce', true
 )
 FROM lockdin_private.ai_openai_period(p_student,now()) p
 CROSS JOIN public.ai_gateway_config c
 LEFT JOIN LATERAL lockdin_private.ai_openai_override(p_student,now()) a ON a.student_id=p_student
 WHERE c.singleton
$$;

REVOKE ALL ON FUNCTION public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer) TO service_role;
REVOKE ALL ON FUNCTION public.ai_openai_student_usage(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_openai_student_usage(uuid) TO service_role;

-- Keep the amount Admin has set, drop the settings that no longer do anything.
UPDATE public.ai_gateway_config
SET settings = settings || jsonb_build_object(
  'paidControls', jsonb_build_object('premiumInr', coalesce(settings->'paidControls'->'premiumInr', '15'::jsonb)),
  'maxConcurrent', greatest(coalesce((settings->>'maxConcurrent')::integer, 0), 30))
WHERE singleton AND settings ? 'paidControls';

-- Empty means unlimited. Which plan a feature needs does not change.
UPDATE public.feature_gates SET daily_limit = NULL WHERE daily_limit IS NOT NULL;

-- ===== Summary =====
select
  (select count(*) from (
-- READ ONLY. Compares a database with what the files in supabase/migrations create (up to 20261227000001).
-- Run in the Supabase SQL Editor. No rows means everything matches.
-- "missing" = the migration that creates it was not applied. "different" = an older or hand-edited version.
WITH want_fn(name, body) AS (VALUES
    ('lockdin_private.activate_my_google_profile()','e3711cc352ac263da275558cbf7942c5'),
    ('lockdin_private.advance_battle(p_room uuid, p_now timestamp with time zone)','dca776af0eac59fe37456bcf0d3456ae'),
    ('lockdin_private.ai_gateway_access(p_student uuid)','45142d43b891f7a7e7af57c27d06a3ff'),
    ('lockdin_private.ai_openai_bonus_usage(p_student uuid, p_kind text, p_start timestamp with time zone, p_purchase uuid, p_now timestamp with time zone)','48ddf5be26a2681e1c6fcd43321b704c'),
    ('lockdin_private.ai_openai_override(p_student uuid, p_now timestamp with time zone)','a211f2f071f141110da14b6b7766582a'),
    ('lockdin_private.ai_openai_period(p_student uuid, p_now timestamp with time zone)','7e90062af3664ecf789b2fa1a9168dc2'),
    ('lockdin_private.battle_award_xp()','55396d6a3b1cef4b9a4b7ccbb41aa685'),
    ('lockdin_private.battle_paid(p_student uuid)','48c5834f805e1b88c1f115c3a26ba667'),
    ('lockdin_private.battle_player_name(p_student uuid, p_fallback text)','db32c2a1e0774efd4ca38a46a58a5784'),
    ('lockdin_private.battle_receive(p_topic text)','1f96d2b1852f248f6807c4d07e6ef527'),
    ('lockdin_private.battle_score(p_room uuid, p_student uuid, p_closed integer)','0cc3586ce23f1ba222858e5503bab935'),
    ('lockdin_private.battle_signal()','ccab8b2622fc878c9515cb806a16d4af'),
    ('lockdin_private.battle_source_current(p_subject uuid, p_chapter uuid, p_source jsonb)','b7f003f54058f610f38ae8bd6fd51a27'),
    ('lockdin_private.bump_learning_catalog_revision()','51be27997289f3171023047b91facf8c'),
    ('lockdin_private.check_syllabus_document()','2292782b785a7ed3ee9661af27f377a7'),
    ('lockdin_private.create_student_profile()','0afcf8a394881009cff07a973c0c192d'),
    ('lockdin_private.enforce_topic_unit_subject()','8746a05f42031d40685fd80728326541'),
    ('lockdin_private.group_battle_child_signal()','46a57b1cf62006fb58291c3f4eb4f476'),
    ('lockdin_private.group_battle_receive(p_topic text)','493cb37cef027ade7aeabdbc710da9b8'),
    ('lockdin_private.group_battle_room_signal()','f77a295142cc24fc3a65c3623bd6053a'),
    ('lockdin_private.group_battle_signal()','55d4d41c4a70bfb77882b5d2f74f952c'),
    ('lockdin_private.has_premium(p_student uuid)','09cfe2af2576949439aa5130e9e28146'),
    ('lockdin_private.hub_can_read(p_student uuid, p_space uuid)','3c610e023e9eee87950e11934ace6f1c'),
    ('lockdin_private.hub_eligible(p_student uuid, p_access text)','c12df73d0e440a3fcdbdaad1613cc84e'),
    ('lockdin_private.hub_receive(p_topic text)','552a853d69febfe1cb9cfe139329ff2d'),
    ('lockdin_private.hub_rotate_topics()','02efb226019214d02dc38d44195f6c77'),
    ('lockdin_private.hub_signal(p_space uuid)','e6011ed13d54731e686b7045790b66da'),
    ('lockdin_private.hub_signal_row()','d7d6ee429be0cff0cc0227ad4444f47b'),
    ('lockdin_private.inbox_items(p_student uuid)','097b92dbbbea7f48ee1b7c199193d768'),
    ('lockdin_private.inbox_receive(p_topic text)','581311364a82283c90800021298fdbc8'),
    ('lockdin_private.inbox_signal()','c1001db70bd51263283e5601acc2eb5d'),
    ('lockdin_private.membership_state(p_student uuid)','b1a55f8463182f92fe55201f093215c4'),
    ('lockdin_private.notify_membership_purchase()','6039eee65999de0d06125d2782d468ce'),
    ('lockdin_private.presence_eligible(p_student uuid)','1f04fc42f282aec425a63a76bdc6aab5'),
    ('lockdin_private.require_live_discussion()','0c259146cf2d2d934c12da907b11c4d5'),
    ('lockdin_private.sync_doubt_xp()','9e2c215d80730e2dfcc61e296a52db20'),
    ('lockdin_private.touch_profile()','a3a8dcc15e232b73d3f5c4abfa43f3d8'),
    ('public.activate_my_google_profile()','a4089ed0c4be60e73979c933481ebdb1'),
    ('public.admin_record_guardian_ai_consent(p_actor text, p_student uuid, p_guardian_contact_hash text, p_verification_method text, p_ai_disclosure_accepted boolean, p_processing_purpose_accepted boolean, p_expires_at timestamp with time zone)','3db8179edd3d6c7fc1944f68f752e4ee'),
    ('public.admin_set_ai_adult_access(p_actor text, p_student uuid, p_verified boolean)','258a7033ed21f3ee10cf4dc422abfd4b'),
    ('public.admin_withdraw_guardian_ai_consent(p_actor text, p_student uuid)','5f5c3bd97ff4ff958df288c4443d25a5'),
    ('public.ai_gateway_add_price(p_actor text, p_model text, p_effective timestamp with time zone, p_input numeric, p_output numeric, p_cached numeric, p_source text)','4b75f6f303183a0ae8c5db97ccc454c5'),
    ('public.ai_gateway_complete(p_owner text, p_feature text, p_request uuid)','23e6f4b42bb697a3708aa1510a8dc6b6'),
    ('public.ai_gateway_dispatch(p_attempt uuid)','2917c2df9e8125382b222216b4ac3413'),
    ('public.ai_gateway_finish(p_attempt uuid, p_status text, p_http integer, p_latency integer, p_usage jsonb)','3d0be2cb07efe398f8e4d77a03d0bdff'),
    ('public.ai_gateway_overview(p_student uuid)','c86b59466872b556f4273c3f04b19793'),
    ('public.ai_gateway_reserve(p_student uuid, p_owner text, p_request uuid, p_feature text, p_task text, p_model text, p_kind text, p_input integer, p_output integer, p_enforce boolean)','1b121d0d0fd5df33ef95f468e3d78dc8'),
    ('public.ai_gateway_save(p_actor text, p_settings jsonb)','81d7931d7e1eee8b29cec05658438f1b'),
    ('public.ai_gateway_student_usage(p_student uuid)','7ccdd1274c05e3747dcd3455570e27e2'),
    ('public.ai_gemini_student_usage(p_student uuid)','6cca24b445d2a00d424caa5ca1e71e7b'),
    ('public.ai_openai_dispatch(p_attempt uuid)','e9e47f900c9795eeb5c70881eb69a514'),
    ('public.ai_openai_finance()','f52fa75cdc8e80a676ce7cab9cfd0c04'),
    ('public.ai_openai_finish(p_attempt uuid, p_status text, p_http integer, p_latency integer, p_usage jsonb)','ef0719823318e6794ca8df81c3894c3b'),
    ('public.ai_openai_reserve(p_student uuid, p_owner text, p_request uuid, p_feature text, p_task text, p_model text, p_kind text, p_input integer, p_output integer)','3d3b9626b3615cb97bfb60868a4f054d'),
    ('public.ai_openai_save_allowance(p_actor text, p_student uuid, p_update jsonb)','80061d7418ab49a8467c6f14dfa6fbae'),
    ('public.ai_openai_student_allowance(p_student uuid)','df09def3af6abd82d0b743aa802bb4c8'),
    ('public.ai_openai_student_usage(p_student uuid)','2dad8c4a12439dbc7292e077ff4fa8e2'),
    ('public.announcement_stats()','f296db8033b76797c247ae7acc372680'),
    ('public.app_inbox(p_student uuid, p_before_at timestamp with time zone, p_before_key text)','18f2081a7e503debab98ea77eb162456'),
    ('public.app_inbox_mark(p_student uuid, p_action text, p_key text, p_cutoff timestamp with time zone)','983e31aeae3c71fa51345b95b31e6cf3'),
    ('public.apply_batch_semester_rollout(p_batch_id uuid)','ae243b2f097790b9ed20ea3a4f0e0a5d'),
    ('public.apply_latest_semester_rollout()','aa36ff500861f04a3c5825562cc987a4'),
    ('public.assign_default_profile_avatar()','6129306e4e5719c0b8a6bda5154eac27'),
    ('public.battle_action(p_student uuid, p_action text, p_room uuid, p_values jsonb)','c2ebf9a3bdd4d41f55d7b6388e632324'),
    ('public.battle_bank_available(p_subject uuid, p_chapter uuid, p_topic uuid, p_difficulty text)','6153aaf1cca0dcbfc0b7d0d7aa72e556'),
    ('public.battle_claim_generation(p_scope text)','9131ccc6d75ba3da972ebd210bfc9f73'),
    ('public.battle_create(p_student uuid, p_request uuid, p_config jsonb, p_invite_hash text)','f27eabf72283fa075ac5919ddc865443'),
    ('public.battle_finish_preparation(p_room uuid, p_lease uuid, p_questions jsonb, p_error text)','59097621dad0a15130cad4637499bdcb'),
    ('public.battle_legacy_action(p_student uuid, p_action text, p_room uuid, p_values jsonb)','59196449e565c88341917cedf7c3629e'),
    ('public.battle_list(p_student uuid)','f60c4b93dfd4ca78f7af19961fb5afa1'),
    ('public.battle_open_room(p_host uuid, p_request uuid, p_config jsonb, p_code text, p_hash text, p_nonce uuid)','582915ecd11330ae6c20640da43c6f1e'),
    ('public.battle_prepare(p_room uuid, p_player uuid, p_retry boolean)','63048ce5ba05e8bfcc21e44c65752fe6'),
    ('public.battle_request_seat(p_student uuid, p_code text, p_existing_room uuid)','bb287e0c8d761761e60935783695021d'),
    ('public.battle_save_generated(p_student uuid, p_request uuid, p_lease uuid, p_config jsonb, p_questions jsonb, p_invite_hash text, p_invite_nonce uuid)','27ccc7e07402922a56dc81b1a0836d44'),
    ('public.canonical_chapter_progress(p_student uuid, p_subject_id uuid)','2db913bb534688b4bcb0129f6233f433'),
    ('public.capture_presence_snapshot(p_source text)','6707ceff45af5ee3ab58272de4c86b13'),
    ('public.change_student_task(p_student uuid, p_action text, p_id uuid, p_data jsonb)','4101bc37b3fd03ef91eeff690a9c2b82'),
    ('public.claim_quiz_arena(p_student uuid, p_request uuid, p_selection jsonb)','27ccffc2d527293ebb1f945bc14f6fcc'),
    ('public.claim_resource_job(p_worker text)','684ac9c76669d95f62116df794470815'),
    ('public.claim_resource_job(p_worker text, p_mimes text[])','b74eda51ef4d5e9dc192265ce2a6a995'),
    ('public.claim_study_document(p_mimes text[])','95664e18fc447e66914787b7174f5c80'),
    ('public.close_due_battles()','c472bdc39aface45d10f874145b1b71c'),
    ('public.complete_resource_job(p_job uuid, p_lease uuid, p_pages jsonb, p_chunks jsonb, p_warnings text, p_checksum text)','fc66a91c6dc686c857296f59157d71cb'),
    ('public.complete_study_document(p_id uuid, p_lease uuid, p_pages integer, p_chunks jsonb)','8fa90649792528bb93d1fc1222f7146e'),
    ('public.consume_feature_entitlement(p_user uuid, p_feature text, p_request_id text, p_use_trial boolean, p_daily_limit integer, p_trial_limit integer, p_usage_date_ist date)','4467eca30ec1c710a86dca02185399ed'),
    ('public.consume_feature_entitlement_v2(p_user uuid, p_feature text, p_request_id text, p_use_trial boolean, p_use_monthly_free boolean, p_daily_limit integer, p_trial_limit integer, p_monthly_free_limit integer, p_usage_date_ist date)','31f808e6eebdfbe2f254c9b3fb2ebcc7'),
    ('public.course_preview_lookup(p_id text, p_page integer)','e117d7d8e9d59b0fa892be78281ddfd3'),
    ('public.delete_study_document(p_id uuid, p_owner uuid)','d740b39de9a16c5dbd488c406af10e63'),
    ('public.dispatch_announcements(p_id uuid)','43db7c43655918c76aacd9bf39bbf181'),
    ('public.edit_chapter_material(p_id text, p_item jsonb, p_permission jsonb, p_actor text)','ddcc030b74cc65208a88ac93a0188dfa'),
    ('public.ensure_chapter_coverage()','cd4bfdf3a984c709b7e27f2b22a590e8'),
    ('public.feature_exam(p_id uuid)','ef58f666248f9a97bbb51ee14ad67719'),
    ('public.finalize_group_battle(p_room_id uuid)','4cd41d29e5b0afafc7db2dca5d431444'),
    ('public.free_launch_end(p_actor text)','edff7fbc84d7a3006135bd9840118f4c'),
    ('public.free_launch_save(p_actor text, p_title text, p_description text, p_starts_at timestamp with time zone, p_duration_days integer, p_enabled boolean)','073be0a5dfe0ed021c649d06983d66f0'),
    ('public.guide_batch_insights(p_days integer, p_subject_id uuid)','1c9336a2488d97f52cf595fa376b79b3'),
    ('public.hub_access(p_student uuid, p_space uuid)','5ac56ead5ff09336df7d63fc16e39640'),
    ('public.hub_admin_usage()','1193de085da86117a34f89390f09d1f0'),
    ('public.hub_join(p_student uuid, p_space uuid, p_token_hash text)','9bcc463e1ac0df2488ee7d272d632aa8'),
    ('public.hub_manage_space(p_space uuid, p_action text, p_values jsonb, p_actor text)','d065616c45a925cd8938ff0308f38be1'),
    ('public.hub_media_claim(p_voice boolean)','07805c4441c1972f19ed272fc9551a53'),
    ('public.hub_media_publish(p_id uuid, p_lease uuid, p_pages integer, p_bytes integer)','b3c191f6d04782de37f3ade015ffe048'),
    ('public.hub_media_reserve(p_student uuid, p_space uuid, p_values jsonb)','9357dc5123aaa8e2425712891a29eeba'),
    ('public.hub_overview(p_student uuid)','b6878e67917f3ba18a548009dbc09ea0'),
    ('public.hub_reaction_counts(p_ids uuid[], p_student uuid)','f190d331f07175f30f0a72d8d7e2d92d'),
    ('public.hub_room_change(p_student uuid, p_space uuid, p_action text, p_values jsonb)','a352da357f983378dd1ea85ec60a27ef'),
    ('public.hub_room_create(p_student uuid, p_room jsonb)','857d0c82d402ea5fb070acfadf18a0c8'),
    ('public.hub_room_timer(p_student uuid, p_space uuid)','39421e73dc6edf67de402c3b0a33d228'),
    ('public.hub_room_timer_change(p_student uuid, p_space uuid, p_action text, p_duration integer)','92d91002b502f4b8d6efeb96370bb45e'),
    ('public.hub_send(p_student uuid, p_space uuid, p_request uuid, p_body text, p_parent uuid, p_poll text[], p_resource text, p_media uuid[])','bc9eeaf93b7aaebf0449543ab7616b38'),
    ('public.hub_student_notifications(p_student uuid)','2360cefd543b0a3fbb1d42353cf85c52'),
    ('public.hub_vote_counts(p_ids uuid[], p_student uuid)','237ef2ff429d1b05d18ddb0a2d5d04fa'),
    ('public.learning_rate_limit(p_key text, p_limit integer, p_seconds integer)','459ac1e6d86fdf84722f0d0d5ef15cc4'),
    ('public.membership_admin(p_actor text, p_action text, p_id text, p_data jsonb)','338c27c9c3cf89f2b056ffc5606f82bf'),
    ('public.membership_ai_reserve(p_student uuid, p_tokens integer, p_user_requests integer, p_user_tokens bigint, p_shared_requests integer, p_shared_tokens bigint)','4b54930f38b40c21ba3804e44895a255'),
    ('public.membership_bind_order(p_receipt uuid, p_order text, p_amount integer, p_currency text)','3e33bce64df6a4c8809f8394bf86dc57'),
    ('public.membership_checkout(p_student uuid, p_plan text, p_code text, p_request uuid, p_expected jsonb)','5118ab6e50f3919e7ae46b714f5fe282'),
    ('public.membership_claim_reconciliation(p_token text)','84fd728b0d8def9d2551a27dec1b1e7b'),
    ('public.membership_expire(p_purchase uuid)','02d2951c3964524b73791c2b62d4392d'),
    ('public.membership_finish_reconciliation(p_purchase uuid, p_lease uuid, p_result text)','1a7305faf16795c6f785ccfe8faea3d4'),
    ('public.membership_for_student(p_student uuid)','b74d7f04409c2c10da2d24228be11ef6'),
    ('public.membership_record_payment(p_order text, p_payment text, p_amount integer, p_currency text, p_captured_at timestamp with time zone, p_refunded integer, p_fee integer, p_dispute text, p_event text, p_kind text, p_event_at timestamp with time zone)','6c5fd246b8491608d5ebacbab8d0170f'),
    ('public.membership_report(p_start timestamp with time zone, p_end timestamp with time zone)','7e98383d4d8f2959c0ec19c158282c0e'),
    ('public.public_announcement()','12f102d859baac647f657d9957362197'),
    ('public.publish_syllabus(p_id uuid)','18053d6f2f7cf1aaa9449fbef37cde28'),
    ('public.purge_expired_guide_sessions()','137d79ed40df37257cba1e3adf62e1f2'),
    ('public.queue_chapter_material(p_id text, p_version uuid, p_actor text)','74013f1f486259b7cc92a0394435bdd7'),
    ('public.refund_feature_entitlement(p_user uuid, p_feature text, p_request_id text)','7213f4adfef3571fc7c369ee6ed0000f'),
    ('public.rescue_attempt_change(p_student uuid, p_attempt uuid, p_action text, p_revision integer, p_answers jsonb)','3fb4997da6cc533d6a28d63ff9a179e9'),
    ('public.rescue_expire_attempts()','a14b08ac6055327dd5c88712659918bc'),
    ('public.rescue_gate(p_student uuid, p_subject uuid, p_window jsonb, p_active boolean)','8f3f6241ae2fdb18ab45dbaea86a0188'),
    ('public.rescue_publish_paper(p_paper uuid, p_expected timestamp with time zone, p_definition jsonb)','15e5723259761369446377c529f36dee'),
    ('public.rescue_start(p_student uuid, p_paper uuid, p_request uuid)','1e12e5c342a1b1f82fbc3b2feac77623'),
    ('public.reserve_study_document(p_owner uuid, p_title text, p_mime text, p_size integer)','eb23337da5a9de740086967fafc700e3'),
    ('public.review_battle_question(p_id uuid, p_action text, p_actor text)','712ecf4ef74928569b9f3244ffed6c94'),
    ('public.score_quiz_arena(p_student uuid, p_request uuid, p_index integer, p_option integer)','c8627d0b46cdfed369f5640a1291a192'),
    ('public.semester_focus(p_student uuid, p_semester integer)','fc51a5bbf7e1599deeac5368392c8ee1'),
    ('public.set_syllabus_document(p_revision uuid, p_document uuid, p_expected uuid, p_actor text)','bbf11f71e0f0b89052b1a670c4842c91'),
    ('public.stage_chapter_material(p_id text, p_version uuid, p_item jsonb, p_permission jsonb, p_actor text)','d6d01c8dade7cc1c7c04713e491206aa'),
    ('public.student_announcements(p_student uuid)','05849bcc97e5e6721481f7aa613788e6'),
    ('public.student_display_name(full_name text, nickname text, email text)','3a0725b1167940c9fe04faf270238760'),
    ('public.student_feedback_counts()','990d09d3cb72eb45e0e9a10031933f12'),
    ('public.student_xp_leaderboard(p_student uuid)','551e34648b30ff7a1b4cf7dd3239cf8c'),
    ('public.student_xp_total(p_student uuid)','61a270b9d92bb6a89b363d6f985a7f92'),
    ('public.study_pack_evidence(p_versions uuid[], p_part integer, p_parts integer, p_limit integer)','3b3ed051d1d836abf41cd5aa7174f461'),
    ('public.study_passages(p_versions uuid[], p_question text, p_overview boolean)','5c5579706e5275c04ebb49e63711656c'),
    ('public.study_private_passages(p_owner uuid, p_ids uuid[], p_question text, p_overview boolean)','d6cfeb800f260f6e13ea0fbfe5163b8a'),
    ('public.study_recent_conversations(p_owner uuid)','715eee7076ac397e9d08467598ee8cd4'),
    ('public.submit_group_battle_answer(p_room_id uuid, p_user_id uuid, p_round integer, p_choice integer)','606d4a9e0af2325239c7eefc444fb320'),
    ('public.submit_student_feedback(p_student uuid, p_id uuid, p_category text, p_title text, p_description text, p_extra text, p_context jsonb)','195eaa7ff13fab7e6c63cedde1b1f659'),
    ('public.sync_topic_subject_from_unit()','684bbe6c1bbcfd7ca491dee390c9b78e'),
    ('public.tick_batch_semester_rollouts()','7dc0e89f44ad72e791cec0989734de0f'),
    ('public.update_student_feedback(p_id uuid, p_revision integer, p_actor text, p_status text, p_note text, p_resolution text, p_response text)','7834760773fd0f2bd8d9c4a947aaa729'),
    ('public.validate_batch_current_semester()','5957ff478344f4ef1134005b1e50e2b0')
), want_table(name, cols, rls) AS (VALUES
    ('lockdin_private.membership_reconcile_tokens','digest,expires_at',true),
    ('public.academic_semesters','academic_year,batch_id,batch_label,created_at,description,id,is_current,name,semester_number,sort_order,status,updated_at',true),
    ('public.activity_log','action,chapter_id,correlation_id,cost_inr,created_at,duration_ms,feature,id,metadata,session_id,status,subject_id,summary,topic_id,user_id',true),
    ('public.ai_gateway_attempts','account_charge_is_free,account_usd,cached_tokens,completed_at,created_at,dispatched_at,estimated_input,estimated_output,exact_usage,fx,http_status,id,input_tokens,kind,latency_ms,lease_until,model,operation_id,pricing_at,shadow_exceeded,standard_inr,standard_usd,status,task,thinking_tokens,total_tokens,uses_bonus_tokens,visible_tokens',true),
    ('public.ai_gateway_audit','action,actor,created_at,id,settings',true),
    ('public.ai_gateway_config','settings,singleton',true),
    ('public.ai_gateway_operations','allowance_end,allowance_kind,allowance_purchase,allowance_revision,allowance_source,allowance_start,completed_at,created_at,feature,id,owner,request_id,reserved_until,student_id,tier',true),
    ('public.ai_gateway_pricing','cached_rate,effective_at,input_rate,model,output_rate,source,verified_on',true),
    ('public.ai_guardian_consents','ai_disclosure_accepted,consented_at,created_at,expires_at,guardian_contact_hash,id,processing_purpose_accepted,recorded_by,status,student_id,verification_method,withdrawn_at',true),
    ('public.ai_openai_student_allowances','bonus_credits,bonus_tokens,expires_at,grades,ordinary,period_kind,period_start,purchase_id,revision,spend_inr,student_id',true),
    ('public.app_announcement_recipients','announcement_id,student_id',true),
    ('public.app_announcements','actor,attempts,audience,body,category,created_at,dashboard,destination,expires_at,id,last_error,public_home,publish_at,retry_at,selected,sent_at,status,title',true),
    ('public.app_inbox_events','created_at,id,kind,reference,student_id',true),
    ('public.app_inbox_receipts','dismissed_at,item,read_at,student_id',true),
    ('public.app_semester_settings','applied_rollout_seq,effective_from,latest_semester_id,rollout_message,rollout_seq,singleton,updated_at,updated_by',true),
    ('public.batch_semester_rollouts','applied_rollout_seq,batch_id,effective_from,rollout_message,rollout_seq,target_semester_id,updated_at,updated_by',true),
    ('public.batches','created_at,current_semester_id,description,id,name,slug,sort_order,status,updated_at',true),
    ('public.battle_bank','answer_schema,answer_type,chapter_id,correct,created_at,difficulty,evidence_excerpt,explanation,fingerprint,hint_ladder,id,marking_rubric,options,question,question_type,reviewed_at,reviewed_by,source,status,subject_id,topic_id,validation_method,worked_solution',true),
    ('public.battle_generation','expires_at,lease,scope,status',true),
    ('public.battle_join_requests','battle_id,created_at,status,student_id',true),
    ('public.brand_watermark_cache','created_at,file_format,file_size,id,object_path,resource_id,source_checksum,version_id,watermark_version',true),
    ('public.community_likes','post_id,student_id',true),
    ('public.community_posts','accepted_id,author_id,content,created_at,deleted_at,display_name,id,kind,resolved,search_vector,status,subject_id,tags,title',true),
    ('public.community_replies','author_id,content,created_at,display_name,id,parent_id,post_id',true),
    ('public.document_chunks','chapter_id,chunk_index,content,id,page_number,resource_id,search_vector,version_id',true),
    ('public.exam_events','active,created_at,end_date,exam_type,featured,id,name,semester,semester_id,start_date,start_time,status,timezone,updated_at',true),
    ('public.feature_gates','daily_limit,description,enabled,feature_key,free_trial_credits,monthly_free_limit,tier,title,updated_at,updated_by',true),
    ('public.feature_usage_ledger','created_at,credits_used,feature_key,id,request_id,usage_date_ist,usage_kind,user_id',true),
    ('public.group_battle_answers','answered_at,choice,is_correct,points_earned,response_ms,room_id,round,user_id',true),
    ('public.group_battle_participants','correct_count,display_name,final_rank,is_host,is_playing,joined_at,last_seen_at,room_id,score,total_response_ms,user_id,xp_awarded',true),
    ('public.group_battle_questions','correct_index,explanation,options,question_text,room_id,round,source',true),
    ('public.group_battle_rooms','chapter_id,created_at,current_round,difficulty,ended_at,expires_at,host_id,host_participates,id,max_players,preparation_error,question_count,request_id,reveal_until,room_code,round_deadline_at,round_started_at,started_at,status,subject_id,timer_seconds',true),
    ('public.guide_asked_questions','asked_at,chapter_id,id,question_fingerprint,question_id,session_id,subject_id,topic_id,user_id',true),
    ('public.guide_avatar_asset_versions','created_at,file_size,height,id,mime_type,public_url,state_key,storage_path,uploaded_by,width',true),
    ('public.guide_avatar_manifest_versions','created_at,enabled,id,manifest,motion_intensity,note,published_by,version',true),
    ('public.guide_avatar_settings','active_manifest,enabled,motion_intensity,singleton,teaser_enabled,updated_at,updated_by',true),
    ('public.guide_content_items','approved_at,content,created_at,id,item_kind,payload,quality_flag,quality_note,reviewed_by,source_references,status,subject_id,title,topic_id,unit_id,updated_at',true),
    ('public.guide_content_jobs','completed_at,created_at,error_message,id,items_generated,requested_by,status,subject_id',true),
    ('public.guide_conversations','created_at,id,last_asked_question_hash,questions_asked_first_session,subject_id,topic_id,updated_at,user_id',true),
    ('public.guide_document_explanations','admin_pinned,approved_at,approved_by,citations_json,created_at,edited_by,error_message,format_version,id,is_shared,overview,processed_pages,requested_by,resource_id,resource_version_id,sections_json,source_checksum,status,total_pages,updated_at',true),
    ('public.guide_explanation_versions','created_at,edit_note,edited_by,explanation_content,explanation_id,id,source_references,status,version',true),
    ('public.guide_explanations','admin_pinned,approved_at,approved_by,created_at,edited_by,explanation_content,id,is_shared,mode,page_number,readable_status,requested_by,resource_id,resource_version_id,source_hash,source_references,status,updated_at,version',true),
    ('public.guide_feedback','admin_note,assistant_excerpt,citations,conversation_id,created_at,id,message_id,rating,reason,reviewed_at,reviewed_by,status,user_id',true),
    ('public.guide_generation_jobs','attempts,created_at,error_message,id,job_type,payload,status,target_key,updated_at,user_id',true),
    ('public.guide_lesson_cache','cache_key,content,created_at,kind,subject_id,topic_id',true),
    ('public.guide_messages','cards,citations,content,conversation_id,created_at,id,lockie_state,request_id,role,user_id',true),
    ('public.guide_notification_preferences','browser_push_enabled,in_app_enabled,opted_in,quiet_end_ist,quiet_start_ist,timezone,updated_at,user_id',true),
    ('public.guide_nudge_deliveries','action_href,body,created_at,delivery_date_ist,id,nudge_key,nudge_type,snooze_until,status,title,updated_at,user_id',true),
    ('public.guide_nudge_events','created_at,event_type,feature_key,id,session_key,user_id',true),
    ('public.guide_persona_versions','banned_phrases,created_at,created_by,emoji_level,greeting_template,hinglish_enabled,id,is_active,lockie_name,style_instructions,tone_dial,version_number',true),
    ('public.guide_session_provisional_topics','chapter_id,created_at,id,is_provisional,learning_objective,order_index,session_id,source_resource_ids,subject_id,title,user_id',true),
    ('public.guide_session_settings','break_interval_minutes,daily_free_limit,default_difficulty,hinglish_default,hint_ladder_enabled,kill_switch_sample_papers,kill_switch_sessions,kill_switch_share_cards,mastery_question_count,mastery_threshold,medium_target_ratio,retention_days,singleton,updated_at,updated_by',true),
    ('public.guide_session_turns','cards,chips,citations,content,created_at,id,lockie_state,request_id,session_id,speaker,stage,turn_index,user_id',true),
    ('public.guide_sessions','autosaved_at,completed_at,confidence_path,created_at,current_chapter_id,current_chunk_index,current_stage,current_topic_id,difficulty_level,exam_id,exam_type,expires_at,id,last_activity_at,plan_id,resume_metadata,selected_chapter_ids,session_day,started_at,state,status,subject_id,updated_at,user_id',true),
    ('public.guide_settings','enabled,motion_default,rollout_at,singleton,updated_at,updated_by,web_search_enabled',true),
    ('public.hub_audit','action,actor,created_at,id,target',true),
    ('public.hub_hidden','hidden_id,student_id',true),
    ('public.hub_invites','expires_at,space_id,token_hash',true),
    ('public.hub_media','attempts,bytes,created_at,expires_at,filename,id,kind,lease,lease_until,message_id,mime,original_path,output_bytes,page_count,source_purged_at,space_id,state,student_id',true),
    ('public.hub_members','goal,goal_completed,joined_at,removed_at,space_id,student_id',true),
    ('public.hub_messages','author_id,body,created_at,deleted_at,edited_at,id,official,parent_id,pinned,poll_options,request_id,search_vector,space_id,vault_resource_id',true),
    ('public.hub_moderators','student_id',true),
    ('public.hub_notifications','created_at,kind,message_id,student_id',true),
    ('public.hub_preferences','handle,notifications,presence,student_id',true),
    ('public.hub_presence','expires_at,space_id,student_id,typing_until',true),
    ('public.hub_reactions','emoji,message_id,student_id',true),
    ('public.hub_read_state','muted,read_at,space_id,student_id',true),
    ('public.hub_reports','created_at,details,id,media_id,message_id,reason,reporter_id,snapshot,space_id,status',true),
    ('public.hub_restrictions','blocked,muted_until,reason,student_id',true),
    ('public.hub_settings','access,eligible_roles,enabled,file_kinds,id,image_mb,pdf_mb,posts_per_minute,retention_days,room_creation,voice_mb,voice_seconds',true),
    ('public.hub_spaces','archived_at,capacity,category,chapter_id,created_at,description,id,kind,name,owner_id,posting,slug,sort_order,subject_id,timer_duration_seconds,timer_ends_at,timer_remaining_seconds,timer_started_at,timer_state,topic,visibility',true),
    ('public.hub_votes','choice,message_id,student_id',true),
    ('public.learning_audit_logs','action,actor,created_at,entity_id,entity_type,id',true),
    ('public.learning_catalog_revision','revision,singleton',true),
    ('public.learning_rate_limits','attempts,key,window_start',true),
    ('public.lockie_contextual_chips','created_at,enabled,id,label,prompt_template,route_prefix,sort_order',true),
    ('public.lockie_site_knowledge','body,category,created_at,id,is_published,keywords,route,slug,summary,title,updated_at,updated_by,version',true),
    ('public.lockie_site_knowledge_versions','body,created_at,edit_note,edited_by,id,keywords,knowledge_id,route,summary,title,version',true),
    ('public.membership_ai_budget','day,requests,scope,tokens',true),
    ('public.membership_audit','action,actor,created_at,detail,id,record_id',true),
    ('public.membership_campaign','description,duration_days,enabled,expires_at,singleton,starts_at,title',true),
    ('public.membership_campaign_visits','campaign_start,first_seen_at,student_id',true),
    ('public.membership_events','id,kind,processed_at,purchase_id',true),
    ('public.membership_grants','actor,expires_at,id,reason,revoked_at,starts_at,student_id',true),
    ('public.membership_plans','draft,id,published,revision',true),
    ('public.membership_promotions','archived,banner,code,description,eligible,enabled,expires_at,first_purchase,headline,id,max_student,max_total,minimum,mode,name,plans,priority,stackable,starts_at,value',true),
    ('public.membership_purchases','amount,campaign_end,captured_at,created_at,dispute_checked_at,expires_at,fee,id,listed,provider_order,provider_payment,reconcile_after,reconcile_lease,refunded_amount,request_id,reserved_until,snapshot,starts_at,state,student_id,verified_at',true),
    ('public.membership_redemptions','promotion_id,purchase_id,state',true),
    ('public.memory_aids','aid_type,approved_at,approved_by,created_at,created_by,explanation,formula_cue,id,is_featured,mnemonic,source_label,status,subject_id,title,topic_id,unit_id,updated_at',true),
    ('public.mistake_items','correct_concept_summary,created_at,ease_factor,first_missed_at,id,incorrect_answer,interval_days,last_reviewed_at,misconception_summary,next_review_at,original_question,question_id,repetition_count,source_kind,source_ref,source_reference,status,subject_id,topic_id,updated_at,user_id',true),
    ('public.mistake_reviews','id,mistake_item_id,next_interval_days,outcome,request_id,reviewed_at,short_feedback,user_id',true),
    ('public.plan_items','completed_at,created_at,display_order,estimated_minutes,id,mission_type,page_end,page_start,resource_id,scheduled_date,status,study_plan_id,title,topic_id,user_id',true),
    ('public.presence_snapshots','active_count,id,snapshot_at,source',true),
    ('public.profiles','academic_semester_id,ai_age_verified_at,avatar_key,avatar_status,avatar_storage_path,avatar_url,batch_id,created_at,current_semester_id,email,full_name,id,is_public,nickname,onboarding_completed,preferred_mode,role,semester,status,theme_preference,updated_at',true),
    ('public.quiz_arena_requests','completed_at,completed_score,free,lease_token,lease_until,request_id,result,selection,student_id,submitted_answers',true),
    ('public.quiz_mastery_events','created_at,id,replanned,score,source_kind,source_ref,subject_id,total,user_id,weak_topic_ids',true),
    ('public.ranked_battle_answers','battle_id,choice,round,student_id,submitted_at',true),
    ('public.ranked_battle_questions','battle_id,closed_at,deadline_at,opens_at,question_id,reveal_until,round,snapshot',true),
    ('public.ranked_battle_reports','battle_id,created_at,reason,round,student_id',true),
    ('public.ranked_battles','arena_v2,chapter_id,created_at,difficulty,ended_at,expires_at,guest,guest_ready,guest_score,guest_seen_at,host,host_ready,host_score,host_seen_at,id,invite_hash,invite_nonce,preparation_error,question_count,request_id,room_code,starts_at,status,subject_id,timer,topic_id,visibility,winner',true),
    ('public.rescue_attempts','answers,attempt_no,deadline,evaluation,evaluation_failed,evaluation_token,evaluation_until,id,paper_id,remaining,request_id,revision,state,student_id,submission_reason,submitted_at,updated_at,version_id',true),
    ('public.rescue_checks','item_id,student_id,subject_id',true),
    ('public.rescue_files','created_at,id,mime,name,page_count,purpose,render_lease,render_state,render_until,size,subject_id,verified',true),
    ('public.rescue_papers','active_version,archived,draft,id,subject_id,updated_at',true),
    ('public.rescue_settings','closes_at,enabled,grace_minutes,id,opens_at,override,show_countdown,show_history',true),
    ('public.rescue_subjects','closes_at,draft,enabled,opens_at,published,subject_id',true),
    ('public.rescue_versions','created_at,definition,id,paper_id',true),
    ('public.resource_jobs','attempts,created_at,error,id,lease_expires_at,lease_token,status,updated_at,version_id,worker_id',true),
    ('public.resource_pages','height,object_path,page_number,version_id,width',true),
    ('public.resource_versions','checksum,created_at,file_name,file_size,id,mime_type,original_path,page_count,permission,publish_requested,resource_id,status,warnings',true),
    ('public.resources','active_version_id,category,created_at,description,distribution_approved,distribution_permission,download_enabled,file_kind,id,is_ai_enabled,pending_version_id,preview_enabled,reference_url,requires_subscription,source_attribution,status,subject_id,title,unit_id,updated_at,watermark_version',true),
    ('public.sample_paper_attempts','answers,created_at,duration_minutes,exam_id,id,max_score,questions,score,started_at,status,subject_id,submitted_at,title,topic_breakdown,user_id',true),
    ('public.semester_subjects','created_at,semester_id,sort_order,subject_id',true),
    ('public.student_chapter_progress','chapter_id,completed_by_source,manually_completed,student_id,updated_at',true),
    ('public.student_document_progress','last_page,last_zoom,resource_id,updated_at,user_id',true),
    ('public.student_feedback','category,created_at,description,extra_reference,feature,has_image,id,page,question_index,reference,response,revision,status,student_id,title,updated_at',true),
    ('public.student_feedback_changes','actor,created_at,id,note,report_id,resolution,response,status',true),
    ('public.student_introduction','outcome,recorded_at,student_id',true),
    ('public.student_introduction_settings','enabled,singleton,steps',true),
    ('public.student_last_activity','activity_type,chapter_id,href,metadata,page_number,resource_id,session_id,step_key,subject_id,subtitle,title,topic_id,updated_at,user_id',true),
    ('public.student_presence_sessions','is_active,last_seen_at,presence_key',true),
    ('public.student_question_ledger','chapter_id,created_at,id,last_seen_at,question_fingerprint,question_id,scope_key,seen_count,subject_id,topic_id,user_id',true),
    ('public.student_semester_notices','batch_id,created_at,dismissed_at,message,rollout_seq,semester_id,user_id',true),
    ('public.student_study_cards','back,box,created_at,fingerprint,front,id,kind,next_review_at,subject_id,topic_id,topic_title,updated_at,user_id',true),
    ('public.student_tasks','completed,deleted_at,description,due_date,id,position,priority,student_id,subject_id,title',true),
    ('public.student_topic_progress','completed,student_id,topic_id,updated_at',true),
    ('public.student_xp_awards','kind,points,revoked_at,source_id,student_id',true),
    ('public.study_chat_messages','content,created_at,id,request_id,resource_versions,role,session_id,source_ids,validated_result',true),
    ('public.study_chat_sessions','created_at,id,user_id',true),
    ('public.study_packs','created_at,id,lease_id,lease_until,manifest,results,user_id',true),
    ('public.study_personal_document_chunks','chunk_index,content,document_id,page_number,search_vector',true),
    ('public.study_personal_documents','attempts,created_at,error,file_size,id,indexed,lease_token,lease_until,mime_type,page_count,purge_after,status,title,user_id',true),
    ('public.study_personal_sources','content,created_at,id,title,user_id',true),
    ('public.study_plans','available_hours_per_day,exam_id,generated_at,id,last_replanned_at,replan_reason,status,subject_id,target_exam_at,user_id,version',true),
    ('public.subjects','code,created_at,credits,description,id,name,semester,slug,sort_order,status,updated_at',true),
    ('public.subscription_entitlements','expires_at,granted_by,note,revoked_at,starts_at,student_id,updated_at',true),
    ('public.syllabus_documents','authorized_by,created_at,exam_type,file_kind,file_name,file_size,id,previous_document_id,subject_id,upload_revision_id,verified_at',true),
    ('public.syllabus_items','id,included,note,sort_order,syllabus_id,topic_id',true),
    ('public.syllabus_revisions','created_at,document_id,exam_type,id,instructions,sort_order,status,subject_id,title,updated_at',true),
    ('public.teachback_sessions','assessment_summary,completed_at,created_at,id,previous_mastery,resulting_mastery,source_references,started_at,status,topic_id,updated_at,user_id',true),
    ('public.teachback_turns','created_at,id,message_content,request_id,safe_summary,session_id,source_references,speaker,turn_index,user_id',true),
    ('public.topic_concept_note_versions','concept_note_id,content,created_at,edit_note,edited_by,id,source_references,status,version',true),
    ('public.topic_concept_notes','approved_at,content,created_at,created_by,id,reviewed_by,source_hash,source_references,status,title,topic_id,updated_at,version',true),
    ('public.topic_exam_question_suggestions','approved_at,created_at,created_by,difficulty,expected_length,id,professor_hinted,question_text,relevance_reason,reviewed_by,source_kind,source_references,status,suggested_marks,topic_id,updated_at',true),
    ('public.topic_graph_jobs','completed_at,created_at,error_message,id,lease_token,lease_until,questions_linked,requested_by,resources_linked,status,subject_id,topics_drafted',true),
    ('public.topic_mastery','confidence,evidence_metadata,last_assessed_at,mastery_level,mastery_score,topic_id,updated_at,user_id',true),
    ('public.topic_prerequisites','created_at,prerequisite_topic_id,topic_id',true),
    ('public.topic_questions','created_at,id,question_id,relationship_type,status,topic_id',true),
    ('public.topic_resources','confidence,created_at,evidence_excerpt,id,page_end,page_start,relationship_type,resource_id,status,topic_id',true),
    ('public.topics','admin_pin,ai_generated,chapter_coverage,confidence_score,created_at,description,exam_weightage,extraction_version,generation_job_id,id,importance,level,name,parent_topic_id,pin_actor,pin_note,pinned_at,sort_order,source_hash,source_metadata,source_resource_id,status,subject_id,syllabus_version,unit_id,updated_at',true),
    ('public.units','created_at,description,display_label,id,name,sort_order,status,subject_id,unit_number,updated_at',true),
    ('public.video_recommendations','approved_at,approved_by,channel_title,created_at,duration_label,id,source_kind,status,subject_id,title,topic_id,transcript_summary,unit_id,updated_at,video_id,why_it_helps,youtube_url',true),
    ('public.watermark_backfill_status','bucket,checksum,error_code,file_size,object_path,page_count,source_key,status,updated_at,verified_at',true),
    ('public.worker_heartbeats','id,last_seen_at,supported_mimes',true)
), have_fn AS (
  SELECT n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' AS name,
         md5(regexp_replace(p.prosrc, '\s+', '', 'g')) AS body
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('public','lockdin_private')
), have_table AS (
  SELECT n.nspname||'.'||c.relname AS name, c.relrowsecurity AS rls,
         array_agg(a.attname::text) AS cols
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE n.nspname IN ('public','lockdin_private') AND c.relkind IN ('r','p')
  GROUP BY 1, 2
)
SELECT 'function' AS kind, w.name, CASE WHEN h.name IS NULL THEN 'missing' ELSE 'different' END AS problem
FROM want_fn w LEFT JOIN have_fn h USING (name) WHERE h.name IS NULL OR h.body <> w.body
UNION ALL
SELECT 'table', w.name, 'missing' FROM want_table w LEFT JOIN have_table h USING (name) WHERE h.name IS NULL
UNION ALL
SELECT 'column', w.name||'.'||col, 'missing'
FROM want_table w JOIN have_table h USING (name) CROSS JOIN LATERAL unnest(string_to_array(w.cols, ',')) col
WHERE NOT col = ANY (h.cols)
UNION ALL
SELECT 'table', w.name, 'row level security is off'
FROM want_table w JOIN have_table h USING (name) WHERE w.rls AND NOT h.rls
ORDER BY 1, 2
  ) c) as problems_found,
  (select settings->'paidControls' from public.ai_gateway_config where singleton) as ai_limit;
