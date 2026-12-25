-- AI Tutor: whiteboard lessons written once per chapter, plus one honest AI limit.
--
-- Money rules after this migration
--  * Every paid AI call a student makes counts in their monthly limit (paidControls.premiumInr, INR 15):
--    OpenAI, a paid Gemini key, Lockie's hosted voice. A free Gemini key costs nothing, so it does not count.
--  * Doubts inside AI Tutor have their own smaller limit (paidControls.tutorInr, INR 5) inside that total.
--  * Lessons themselves are free for everyone and are never charged to a student.
-- Safe to run more than once.

-- 1. Lessons ---------------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.tutor_chapters (
  unit_id uuid PRIMARY KEY REFERENCES public.units(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  live_version integer CHECK (live_version > 0),
  draft_version integer CHECK (draft_version > 0),
  job_status text NOT NULL DEFAULT 'idle' CHECK (job_status IN ('idle','running','failed','ready')),
  job_id uuid,
  job_step text NOT NULL DEFAULT '' CHECK (char_length(job_step) <= 200),
  job_done integer NOT NULL DEFAULT 0,
  job_total integer NOT NULL DEFAULT 0,
  job_error text NOT NULL DEFAULT '' CHECK (char_length(job_error) <= 500),
  job_beat_at timestamptz,
  sources jsonb NOT NULL DEFAULT '[]',
  cost_inr numeric NOT NULL DEFAULT 0,
  published_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tutor_chapters_subject_idx ON public.tutor_chapters(subject_id);

CREATE TABLE IF NOT EXISTS public.tutor_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 40),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  brief jsonb NOT NULL DEFAULT '{}',
  lesson jsonb,
  notes text NOT NULL DEFAULT '',
  edited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (unit_id, version, position)
);

CREATE TABLE IF NOT EXISTS public.tutor_doubts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.tutor_topics(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (char_length(scope) BETWEEN 1 AND 40),
  question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 600),
  match_key text NOT NULL CHECK (char_length(match_key) BETWEEN 1 AND 700),
  answer jsonb NOT NULL,
  shared boolean NOT NULL DEFAULT false,
  asked_by uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  used integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tutor_doubts_reuse_idx ON public.tutor_doubts(topic_id, scope, match_key) WHERE shared;
CREATE INDEX IF NOT EXISTS tutor_doubts_asker_idx ON public.tutor_doubts(asked_by);

CREATE TABLE IF NOT EXISTS public.tutor_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 240),
  topic_ids uuid[] NOT NULL CHECK (cardinality(topic_ids) BETWEEN 1 AND 400),
  state jsonb NOT NULL DEFAULT '{}' CHECK (pg_column_size(state) <= 60000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '90 days'
);
CREATE INDEX IF NOT EXISTS tutor_sessions_student_idx ON public.tutor_sessions(student_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS tutor_sessions_expiry_idx ON public.tutor_sessions(expires_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tutor_chapters','tutor_topics','tutor_doubts','tutor_sessions'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_server_only', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)', t || '_server_only', t);
  END LOOP;
END $$;

INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tutor-pictures', 'tutor-pictures', false, 2097152, ARRAY['image/webp'])
ON CONFLICT (id) DO NOTHING;

-- One generation per chapter at a time. A run that stopped reporting for 4 minutes can be taken over.
CREATE OR REPLACE FUNCTION public.tutor_claim_job(p_unit uuid, p_job uuid) RETURNS boolean
LANGUAGE sql SET search_path='' AS $$
  WITH claimed AS (
    UPDATE public.tutor_chapters SET job_status='running', job_id=p_job, job_error='', job_beat_at=now(), updated_at=now()
    WHERE unit_id=p_unit AND (job_status<>'running' OR job_beat_at IS NULL OR job_beat_at<now()-interval '4 minutes')
    RETURNING 1)
  SELECT EXISTS(SELECT FROM claimed)
$$;

CREATE OR REPLACE FUNCTION public.tutor_doubt_used(p_doubt uuid) RETURNS void
LANGUAGE sql SET search_path='' AS $$
  UPDATE public.tutor_doubts SET used=used+1 WHERE id=p_doubt
$$;

-- 2. Money -----------------------------------------------------------------------------------------

INSERT INTO public.ai_gateway_pricing(model,effective_at,input_rate,output_rate,cached_rate,source,verified_on) VALUES
  -- Voice is billed per character: "input tokens" are characters here.
  ('kokoro-82m','2026-12-01T00:00:00Z',0.99,0,0.99,'https://deepinfra.com/models/text-to-speech','2026-12-25'),
  ('gpt-image-2.5-flare','2026-12-01T00:00:00Z',5,30,5,'https://developers.openai.com/api/docs/models/gpt-image-2.5-flare','2026-12-25')
ON CONFLICT (model,effective_at) DO NOTHING;

-- The Gemini key in use is a free one, so past and present Gemini calls cost nothing.
-- Admin > AI management switches this to "paid" the day billing is turned on.
UPDATE public.ai_gateway_attempts SET account_charge_is_free=true, account_usd=0
WHERE model LIKE 'gemini%' AND account_charge_is_free IS DISTINCT FROM true
  AND (SELECT settings->>'tier' FROM public.ai_gateway_config WHERE singleton)='unverified';
UPDATE public.ai_gateway_config
SET settings=jsonb_set(settings,'{tier}','"free"') WHERE singleton AND settings->>'tier'='unverified';
UPDATE public.ai_gateway_config
SET settings=jsonb_set(settings,'{paidControls,tutorInr}','5')
WHERE singleton AND settings ? 'paidControls' AND NOT settings->'paidControls' ? 'tutorInr';

-- What a student has really cost since p_since, across every feature and every model.
CREATE OR REPLACE FUNCTION lockdin_private.ai_student_spent(p_student uuid, p_since timestamptz, p_feature text DEFAULT NULL)
RETURNS numeric LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(sum(a.standard_inr),0)
  FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
  WHERE o.student_id=p_student AND a.created_at>=p_since
    AND (p_feature IS NULL OR o.feature=p_feature)
    AND (a.model NOT LIKE 'gemini%' OR a.account_charge_is_free IS DISTINCT FROM true)
    AND (a.dispatched_at IS NOT NULL OR a.completed_at IS NULL AND a.lease_until>now())
$$;

-- Members keep their own billing month. Everyone else gets the calendar month (IST).
CREATE OR REPLACE FUNCTION lockdin_private.ai_student_month(p_student uuid, p_now timestamptz)
RETURNS TABLE(kind text,begins timestamptz,ends timestamptz,purchase uuid)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH member AS (SELECT * FROM lockdin_private.ai_openai_period(p_student,p_now))
  SELECT * FROM member
  UNION ALL
  SELECT 'free', date_trunc('month',p_now AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata',
    (date_trunc('month',p_now AT TIME ZONE 'Asia/Kolkata')+interval '1 month') AT TIME ZONE 'Asia/Kolkata', NULL::uuid
  WHERE p_student IS NOT NULL AND NOT EXISTS (SELECT FROM member)
$$;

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
   user_cost:=lockdin_private.ai_student_spent(p_student,period.begins);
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


-- Any paid call that is not a plain OpenAI member call: paid Gemini, and everything inside AI Tutor.
CREATE OR REPLACE FUNCTION public.ai_student_reserve(
  p_student uuid, p_request uuid, p_feature text, p_task text, p_model text, p_kind text,
  p_input integer, p_output integer
) RETURNS jsonb
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE cfg jsonb; period record; price public.ai_gateway_pricing; now_at timestamptz; cost numeric;
  total_limit numeric; tutor_limit numeric; reserve jsonb; free_model boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
 now_at:=clock_timestamp();
 SELECT settings INTO cfg FROM public.ai_gateway_config WHERE singleton;
 IF p_student IS NULL THEN RETURN jsonb_build_object('error','access'); END IF;
 free_model:=p_model LIKE 'gemini%' AND cfg->>'tier'='free';
 IF NOT free_model THEN
   IF cfg->>'fx' IS NULL THEN RETURN jsonb_build_object('error','access'); END IF;
   SELECT * INTO price FROM public.ai_gateway_pricing WHERE model=p_model AND effective_at<=now_at
     ORDER BY effective_at DESC LIMIT 1;
   IF NOT FOUND THEN RETURN jsonb_build_object('error','unpriced'); END IF;
   cost:=((p_input*price.input_rate+p_output*price.output_rate)/1000000)*(cfg->>'fx')::numeric;
   SELECT * INTO period FROM lockdin_private.ai_student_month(p_student,now_at);
   total_limit:=coalesce((lockdin_private.ai_openai_override(p_student,now_at)).spend_inr,
     (cfg->'paidControls'->>'premiumInr')::numeric,15);
   IF p_feature='ai_tutor' THEN
     tutor_limit:=coalesce((cfg->'paidControls'->>'tutorInr')::numeric,5);
     IF lockdin_private.ai_student_spent(p_student,period.begins,'ai_tutor')+cost>tutor_limit
     THEN RETURN jsonb_build_object('error','tutor_budget','resetAt',period.ends); END IF;
   END IF;
   IF lockdin_private.ai_student_spent(p_student,period.begins)+cost>total_limit
   THEN RETURN jsonb_build_object('error','budget','resetAt',period.ends); END IF;
 END IF;
 reserve:=public.ai_gateway_reserve(p_student,p_student::text,p_request,p_feature,p_task,p_model,p_kind,p_input,p_output,false);
 IF reserve ? 'attempt' AND NOT free_model THEN
   UPDATE public.ai_gateway_attempts SET account_usd=NULL,account_charge_is_free=false WHERE id=(reserve->>'attempt')::uuid;
 END IF;
 RETURN reserve;
END $$;

-- How much of the AI Tutor doubt limit is used, and when it comes back.
CREATE OR REPLACE FUNCTION public.ai_tutor_usage(p_student uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT jsonb_build_object('resetAt',p.ends,
    'spentInr',lockdin_private.ai_student_spent(p_student,p.begins,'ai_tutor'),
    'capInr',coalesce((c.settings->'paidControls'->>'tutorInr')::numeric,5),
    'geminiFree',c.settings->>'tier'='free')
  FROM lockdin_private.ai_student_month(p_student,now()) p CROSS JOIN public.ai_gateway_config c WHERE c.singleton
$$;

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
   'spentInr', lockdin_private.ai_student_spent(p_student,p.begins),
   'configuredEnforce', true
 )
 FROM lockdin_private.ai_openai_period(p_student,now()) p
 CROSS JOIN public.ai_gateway_config c
 LEFT JOIN LATERAL lockdin_private.ai_openai_override(p_student,now()) a ON a.student_id=p_student
 WHERE c.singleton
$$;

REVOKE ALL ON FUNCTION public.tutor_claim_job(uuid,uuid), public.tutor_doubt_used(uuid), public.ai_tutor_usage(uuid),
  public.ai_student_reserve(uuid,uuid,text,text,text,text,integer,integer),
  public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer),
  public.ai_openai_student_usage(uuid),
  lockdin_private.ai_student_spent(uuid,timestamptz,text), lockdin_private.ai_student_month(uuid,timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tutor_claim_job(uuid,uuid), public.tutor_doubt_used(uuid), public.ai_tutor_usage(uuid),
  public.ai_student_reserve(uuid,uuid,text,text,text,text,integer,integer),
  public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer),
  public.ai_openai_student_usage(uuid),
  lockdin_private.ai_student_spent(uuid,timestamptz,text), lockdin_private.ai_student_month(uuid,timestamptz)
  TO service_role;
