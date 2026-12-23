-- Raise Study Companion output token cap and per-request OpenAI reserve ceilings
-- while keeping the collective 45 INR monthly safety cap intact.

UPDATE public.ai_gateway_config
SET settings = jsonb_set(settings, '{maxOutput}', '16384'::jsonb, true)
WHERE singleton;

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
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
 cfg jsonb; policy jsonb; fx numeric; price public.ai_gateway_pricing%ROWTYPE; op public.ai_gateway_operations%ROWTYPE;
 period record; adjustment record;
 now_at timestamptz; day_at timestamptz; month_at timestamptz; cost numeric; ceiling numeric;
 ordinary_limit integer; grade_limit integer; user_limit numeric; rpm integer;
 day_cost numeric; month_cost numeric; total_cost numeric; user_cost numeric; subsidy numeric;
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
 ceiling:=CASE WHEN p_model='gpt-6.1-terra' THEN 2.50
   WHEN p_task IN ('quiz','quiz-hard','battle','battle-hard','admin-questions','study-pack','studio','study-basic','study-advanced','flashcards','source-guide') THEN 1.20 ELSE 0.25 END;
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
   ordinary_limit:=coalesce(adjustment.ordinary,ordinary_limit);
   grade_limit:=coalesce(adjustment.grades,grade_limit);
   user_limit:=coalesce(adjustment.spend_inr,user_limit);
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
 IF day_cost+cost>least((policy->>'dailyInr')::numeric,45)
   OR month_cost+cost>least((policy->>'monthlyInr')::numeric,45)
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
   IF delivered>=(CASE WHEN p_feature='rescue' THEN grade_limit ELSE ordinary_limit END) THEN
     RETURN jsonb_build_object('error','budget');
   END IF;
 END IF;

 IF op.id IS NULL THEN
   INSERT INTO public.ai_gateway_operations(owner,student_id,feature,task,request_id,allowance_kind,allowance_start,allowance_purchase,allowance_source,reserved_until)
   VALUES(p_owner,p_student,p_feature,p_task,p_request,period.kind,period.begins,period.purchase,period.source,now_at+interval '2 minutes')
   RETURNING * INTO op;
 ELSE
   UPDATE public.ai_gateway_operations SET reserved_until=now_at+interval '2 minutes' WHERE id=op.id;
 END IF;
 INSERT INTO public.ai_gateway_attempts(operation_id,model,kind,estimated_input,estimated_output,lease_until)
 VALUES(op.id,p_model,p_kind,p_input,p_output,now_at+interval '2 minutes')
 RETURNING id INTO op.id;
 RETURN jsonb_build_object('attempt',op.id,'cost',cost);
END;
$function$;

REVOKE ALL ON FUNCTION public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer) TO service_role;
