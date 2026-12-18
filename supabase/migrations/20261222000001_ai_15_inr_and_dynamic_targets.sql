-- Set default per-student AI spending limit from 45 INR to 15 INR, allow Admin overrides up to 1000 INR,
-- remove the hardcoded 45 INR clamp on global daily/monthly caps in ai_openai_reserve,
-- and dynamically scale student request targets shown in Profile/Settings based on effective INR allowance.

ALTER TABLE public.ai_openai_student_allowances
  DROP CONSTRAINT IF EXISTS ai_openai_student_allowances_spend_inr_check;
ALTER TABLE public.ai_openai_student_allowances
  ADD CONSTRAINT ai_openai_student_allowances_spend_inr_check CHECK (spend_inr BETWEEN 0 AND 1000);

UPDATE public.ai_gateway_config
SET settings = jsonb_set(
  settings,
  '{paidControls}',
  COALESCE(settings->'paidControls', '{}'::jsonb) || jsonb_build_object(
    'premiumInr', 15,
    'trialInr', 15
  )
)
WHERE singleton AND settings ? 'paidControls';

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
  adjustment public.ai_openai_student_allowances; source text:='included'; used_credits integer;
  op public.ai_gateway_operations; now_at timestamptz; day_at timestamptz; month_at timestamptz;
  fx numeric; cost numeric; ceiling numeric; reserve jsonb;
  ordinary_limit integer; grade_limit integer; user_limit numeric; inr_scale numeric; rpm integer;
  day_cost numeric; month_cost numeric; total_cost numeric; subsidy numeric; user_cost numeric;
  user_day integer; recent_count integer; running integer; delivered integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
 now_at:=clock_timestamp();
 day_at:=date_trunc('day',now_at AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
 month_at:=date_trunc('month',now_at AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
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
 ceiling:=CASE WHEN p_model='gpt-6.1-terra' THEN 1.80
   WHEN p_task IN ('quiz','quiz-hard','battle','battle-hard','admin-questions','study-pack','studio','study-basic','flashcards','source-guide') THEN 0.40 ELSE 0.08 END;
 IF cost>ceiling THEN RETURN jsonb_build_object('error','size'); END IF;
 SELECT * INTO op FROM public.ai_gateway_operations WHERE owner=p_owner AND feature=p_feature AND request_id=p_request;
 IF FOUND AND (op.allowance_start IS DISTINCT FROM period.begins OR op.allowance_kind IS DISTINCT FROM period.kind
   OR op.allowance_purchase IS DISTINCT FROM period.purchase)
 THEN RETURN jsonb_build_object('error','duplicate'); END IF;

 ordinary_limit:=CASE WHEN period.kind='trial' THEN (policy->>'trialOrdinary')::integer ELSE (policy->>'premiumOrdinary')::integer END;
 grade_limit:=CASE WHEN period.kind='trial' THEN (policy->>'trialGrades')::integer ELSE (policy->>'premiumGrades')::integer END;
 user_limit:=CASE WHEN period.kind='trial' THEN (policy->>'trialInr')::numeric ELSE (policy->>'premiumInr')::numeric END;
 IF p_student IS NOT NULL THEN
   adjustment:=lockdin_private.ai_openai_override(p_student,now_at);
   user_limit:=coalesce(adjustment.spend_inr,user_limit);
   inr_scale:=GREATEST(0, coalesce(user_limit, 15)) / 45.0;
   ordinary_limit:=coalesce(adjustment.ordinary, GREATEST(0, round(coalesce(ordinary_limit, 10000) * inr_scale)::integer));
   grade_limit:=coalesce(adjustment.grades, GREATEST(0, round(coalesce(grade_limit, 1000) * inr_scale)::integer));
 END IF;
 rpm:=CASE WHEN p_model='gpt-6-luna' THEN (policy->>'lunaRpm')::integer ELSE (policy->>'terraRpm')::integer END;
 SELECT coalesce(sum(a.standard_inr) FILTER(WHERE a.created_at>=day_at),0),
   coalesce(sum(a.standard_inr) FILTER(WHERE a.created_at>=month_at),0),
   coalesce(sum(a.standard_inr),0),
   count(*) FILTER(WHERE a.model=p_model AND a.created_at>now_at-interval '1 minute'),
   count(*) FILTER(WHERE a.completed_at IS NULL AND a.lease_until>now_at),
   count(*) FILTER(WHERE o.student_id=p_student AND a.created_at>=day_at),
   coalesce(sum(a.standard_inr) FILTER(WHERE o.student_id=p_student AND o.allowance_kind=period.kind
     AND o.allowance_start=period.begins AND o.allowance_purchase IS NOT DISTINCT FROM period.purchase),0),
   coalesce(sum(a.standard_inr) FILTER(WHERE o.allowance_kind=period.kind AND
     CASE WHEN period.kind='trial' THEN o.allowance_start=period.begins ELSE a.created_at>=month_at END),0)
 INTO day_cost,month_cost,total_cost,recent_count,running,user_day,user_cost,subsidy
 FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
 WHERE a.model IN ('gpt-6-luna','gpt-6.1-terra') AND (a.dispatched_at IS NOT NULL OR a.completed_at IS NULL AND a.lease_until>now_at);
 IF day_cost+cost>(policy->>'dailyInr')::numeric
   OR month_cost+cost>(policy->>'monthlyInr')::numeric
   OR recent_count>=rpm OR running>=least((cfg->>'maxConcurrent')::integer,2)
   OR user_day>=(policy->>'dailyAttempts')::integer
   OR (p_student IS NOT NULL AND user_cost+cost>user_limit)
   OR (period.kind='trial' AND subsidy+cost>(policy->>'trialGlobalInr')::numeric)
   OR (period.kind='grant' AND subsidy+cost>(policy->>'grantMonthlyInr')::numeric)
 THEN RETURN jsonb_build_object('error','budget'); END IF;
 IF p_student IS NOT NULL THEN
   SELECT count(*) INTO delivered FROM public.ai_gateway_operations o
    WHERE o.student_id=p_student AND o.allowance_kind=period.kind AND o.allowance_start=period.begins
      AND o.allowance_purchase IS NOT DISTINCT FROM period.purchase AND o.id IS DISTINCT FROM op.id
      AND o.allowance_source='included' AND (o.feature='rescue')=(p_feature='rescue') AND (o.completed_at IS NOT NULL OR o.reserved_until>now_at);
   IF p_feature='rescue' AND delivered>=grade_limit THEN RETURN jsonb_build_object('error','budget'); END IF;
   IF p_feature<>'rescue' AND delivered>=ordinary_limit THEN
     IF adjustment.revision IS NULL THEN RETURN jsonb_build_object('error','budget'); END IF;
     SELECT count(*) INTO used_credits FROM public.ai_gateway_operations o
      WHERE o.student_id=p_student AND o.allowance_kind=period.kind AND o.allowance_start=period.begins
       AND o.allowance_purchase IS NOT DISTINCT FROM period.purchase AND o.id IS DISTINCT FROM op.id
       AND o.allowance_source='credit' AND (o.completed_at IS NOT NULL OR o.reserved_until>now_at);
     IF used_credits<adjustment.bonus_credits THEN source:='credit';
     ELSIF lockdin_private.ai_openai_bonus_usage(p_student,period.kind,period.begins,period.purchase,now_at)
         +p_input::bigint+p_output<=adjustment.bonus_tokens THEN source:='tokens';
     ELSE RETURN jsonb_build_object('error','budget'); END IF;
   END IF;
 END IF;
 reserve:=public.ai_gateway_reserve(p_student,p_owner,p_request,p_feature,p_task,p_model,p_kind,p_input,p_output,false);
 IF reserve ? 'attempt' THEN
   UPDATE public.ai_gateway_attempts SET account_usd=NULL,account_charge_is_free=false,uses_bonus_tokens=(source='tokens') WHERE id=(reserve->>'attempt')::uuid
   RETURNING operation_id INTO op.id;
   UPDATE public.ai_gateway_operations SET allowance_kind=period.kind,allowance_start=period.begins,
     allowance_end=period.ends,allowance_purchase=period.purchase,allowance_source=source,
     allowance_revision=adjustment.revision WHERE id=op.id;
 END IF;
 RETURN reserve;
END $$;

CREATE OR REPLACE FUNCTION public.ai_openai_student_usage(p_student uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH period AS (SELECT * FROM lockdin_private.ai_openai_period(p_student,now())),
 controls AS (SELECT settings->'paidControls' p FROM public.ai_gateway_config WHERE singleton),
 resolved AS (
   SELECT
     b.kind,
     b.begins,
     b.ends,
     b.purchase,
     c.p,
     a.ordinary,
     a.grades,
     a.spend_inr,
     coalesce(
       a.spend_inr::numeric,
       (c.p->(CASE WHEN b.kind='trial' THEN 'trialInr' ELSE 'premiumInr' END))::numeric,
       15
     ) AS effective_spend_cap_inr
   FROM period b
   CROSS JOIN controls c
   LEFT JOIN LATERAL lockdin_private.ai_openai_override(p_student,now()) a ON a.student_id=p_student
 )
 SELECT jsonb_build_object(
   'tier', r.kind,
   'resetAt', r.ends,
   'usage', jsonb_build_object(
     'study', count(*) FILTER(WHERE o.feature<>'rescue'),
     'rescue', count(*) FILTER(WHERE o.feature='rescue')
   ),
   'targets', jsonb_build_object(
     'study', coalesce(
       to_jsonb(r.ordinary),
       to_jsonb(GREATEST(0, round(coalesce((r.p->(CASE WHEN r.kind='trial' THEN 'trialOrdinary' ELSE 'premiumOrdinary' END))::numeric, 10000) * (GREATEST(0, r.effective_spend_cap_inr) / 45.0))::integer))
     ),
     'rescue', coalesce(
       to_jsonb(r.grades),
       to_jsonb(GREATEST(0, round(coalesce((r.p->(CASE WHEN r.kind='trial' THEN 'trialGrades' ELSE 'premiumGrades' END))::numeric, 1000) * (GREATEST(0, r.effective_spend_cap_inr) / 45.0))::integer))
     )
   ),
   'spendCapInr', to_jsonb(r.effective_spend_cap_inr),
   'spentInr', coalesce((SELECT sum(att.standard_inr)
     FROM public.ai_gateway_attempts att JOIN public.ai_gateway_operations s ON s.id=att.operation_id
     WHERE s.student_id=p_student AND s.allowance_kind=r.kind AND s.allowance_start=r.begins
       AND s.allowance_purchase IS NOT DISTINCT FROM r.purchase
       AND att.model IN ('gpt-6-luna','gpt-6.1-terra')
       AND (att.dispatched_at IS NOT NULL OR att.completed_at IS NULL AND att.lease_until>now())), 0),
   'configuredEnforce', true
 )
 FROM resolved r
 LEFT JOIN public.ai_gateway_operations o ON o.student_id=p_student
   AND o.allowance_kind=r.kind AND o.allowance_start=r.begins AND o.allowance_purchase IS NOT DISTINCT FROM r.purchase
   AND o.completed_at IS NOT NULL
 GROUP BY r.kind, r.begins, r.ends, r.purchase, r.p, r.ordinary, r.grades, r.spend_inr, r.effective_spend_cap_inr
$$;

REVOKE ALL ON FUNCTION public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer) TO service_role;
REVOKE ALL ON FUNCTION public.ai_openai_student_usage(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_openai_student_usage(uuid) TO service_role;
