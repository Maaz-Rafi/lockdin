-- Lockie explains everything in full. One answer may now be as long as a whole lesson before it is cut.
-- The monthly limits per student stay exactly as they are.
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
 -- Size guard for one request. Room for a long lesson with every step; real answers cost far less than this.
 ceiling:=CASE WHEN p_model='gpt-6.1-terra' THEN 1.80 ELSE 1.20 END;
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
