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
