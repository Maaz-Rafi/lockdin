INSERT INTO public.ai_gateway_pricing(model,effective_at,input_rate,output_rate,cached_rate,source,verified_on)
VALUES
 ('gpt-6-luna','2026-11-15T00:00:00Z',0.10,0.50,0.01,'https://developers.openai.com/api/docs/models/gpt-6-luna','2026-11-15'),
 ('gpt-6.1-terra','2026-11-15T00:00:00Z',1,5,0.05,'https://developers.openai.com/api/docs/models/gpt-6.1-terra','2026-11-15');

UPDATE public.ai_gateway_config SET settings=settings || jsonb_build_object('paidControls',
 '{"premiumOrdinary":60,"premiumGrades":4,"premiumInr":10,"trialOrdinary":30,"trialGrades":2,"trialInr":2.5,
   "dailyInr":5,"monthlyInr":10,"trialGlobalInr":750,"grantMonthlyInr":10,
   "dailyAttempts":12,"lunaRpm":6,"terraRpm":2}'::jsonb)
WHERE singleton AND NOT (settings ? 'paidControls');

ALTER TABLE public.ai_gateway_operations
 ADD COLUMN allowance_kind text CHECK (allowance_kind IN ('paid','grant','trial','admin')),
 ADD COLUMN allowance_start timestamptz,
 ADD COLUMN allowance_end timestamptz,
 ADD COLUMN allowance_purchase uuid REFERENCES public.membership_purchases(id);

CREATE INDEX ai_gateway_allowance_operations
 ON public.ai_gateway_operations(student_id,allowance_kind,allowance_start,feature)
 WHERE allowance_kind IS NOT NULL;
CREATE INDEX ai_gateway_openai_active
 ON public.ai_gateway_attempts(lease_until) WHERE completed_at IS NULL AND model IN ('gpt-6-luna','gpt-6.1-terra');

CREATE FUNCTION lockdin_private.ai_openai_period(p_student uuid,p_now timestamptz)
RETURNS TABLE(kind text,begins timestamptz,ends timestamptz,purchase uuid)
LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE member jsonb; anchor timestamptz; expiry timestamptz; previous timestamptz; month_offset integer;
BEGIN
 IF p_student IS NULL THEN
   RETURN QUERY SELECT 'admin',date_trunc('month',p_now AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata',
     (date_trunc('month',p_now AT TIME ZONE 'Asia/Kolkata')+interval '1 month') AT TIME ZONE 'Asia/Kolkata',NULL::uuid;
   RETURN;
 END IF;
 SELECT lockdin_private.membership_state(p_student) INTO member;
 IF coalesce((member->>'approved')::boolean,false)=false THEN RETURN; END IF;
 IF member->>'paidUntil' IS NOT NULL THEN
   SELECT m.id,m.starts_at,m.expires_at INTO purchase,anchor,expiry
   FROM public.membership_purchases m WHERE m.student_id=p_student AND m.state IN ('captured','disputed')
     AND m.starts_at<=p_now AND m.expires_at>p_now
   ORDER BY m.starts_at,m.id LIMIT 1;
   IF anchor IS NOT NULL THEN kind:='paid'; END IF;
 END IF;
 IF anchor IS NULL AND member->>'grantUntil' IS NOT NULL THEN
   SELECT min(g.starts_at),max(g.expires_at) INTO anchor,expiry FROM (
     SELECT starts_at,expires_at FROM public.membership_grants WHERE student_id=p_student AND revoked_at IS NULL
     UNION ALL SELECT starts_at,expires_at FROM public.subscription_entitlements WHERE student_id=p_student AND revoked_at IS NULL
   ) g WHERE g.starts_at<=p_now AND g.expires_at>p_now;
   IF anchor IS NOT NULL THEN
     -- Preserve the original anchor through contiguous grant extensions.
     LOOP
       SELECT min(g.starts_at) INTO previous FROM (
         SELECT starts_at,expires_at FROM public.membership_grants WHERE student_id=p_student AND revoked_at IS NULL
         UNION ALL SELECT starts_at,expires_at FROM public.subscription_entitlements WHERE student_id=p_student AND revoked_at IS NULL
       ) g WHERE g.starts_at<anchor AND g.expires_at>=anchor;
       EXIT WHEN previous IS NULL;
       anchor:=previous;
     END LOOP;
     kind:='grant';
   END IF;
 END IF;
 IF anchor IS NOT NULL THEN
   month_offset:=(extract(year FROM age(date_trunc('month',p_now AT TIME ZONE 'Asia/Kolkata'),
      date_trunc('month',anchor AT TIME ZONE 'Asia/Kolkata')))*12+
      extract(month FROM age(date_trunc('month',p_now AT TIME ZONE 'Asia/Kolkata'),
      date_trunc('month',anchor AT TIME ZONE 'Asia/Kolkata'))))::integer;
   begins:=((anchor AT TIME ZONE 'Asia/Kolkata')+make_interval(months=>month_offset)) AT TIME ZONE 'Asia/Kolkata';
   IF begins>p_now THEN
     month_offset:=month_offset-1;
     begins:=((anchor AT TIME ZONE 'Asia/Kolkata')+make_interval(months=>month_offset)) AT TIME ZONE 'Asia/Kolkata';
   END IF;
   ends:=least(expiry,((anchor AT TIME ZONE 'Asia/Kolkata')+make_interval(months=>month_offset+1)) AT TIME ZONE 'Asia/Kolkata');
   RETURN NEXT;
 ELSIF jsonb_typeof(member->'trial')='object' THEN
   RETURN QUERY SELECT 'trial',(member->'trial'->>'startsAt')::timestamptz,
     (member->'trial'->>'expiresAt')::timestamptz,NULL::uuid;
 END IF;
END $$;

CREATE FUNCTION public.ai_openai_reserve(p_student uuid,p_owner text,p_request uuid,p_feature text,p_task text,
 p_model text,p_kind text,p_input integer,p_output integer) RETURNS jsonb
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE cfg jsonb; policy jsonb; period record; price public.ai_gateway_pricing;
  op public.ai_gateway_operations; now_at timestamptz; day_at timestamptz; month_at timestamptz;
  fx numeric; cost numeric; ceiling numeric; reserve jsonb;
  ordinary_limit integer; grade_limit integer; user_limit numeric; rpm integer;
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
 ceiling:=CASE WHEN p_model='gpt-6.1-terra' THEN CASE WHEN p_task='rescue-grading' THEN 1.30 ELSE 0.80 END
   WHEN p_task IN ('quiz','quiz-hard','battle','battle-hard','admin-questions','study-pack') THEN 0.30 ELSE 0.08 END;
 IF cost>ceiling THEN RETURN jsonb_build_object('error','size'); END IF;
 SELECT * INTO op FROM public.ai_gateway_operations WHERE owner=p_owner AND feature=p_feature AND request_id=p_request;
 IF FOUND AND (op.allowance_start IS DISTINCT FROM period.begins OR op.allowance_kind IS DISTINCT FROM period.kind
   OR op.allowance_purchase IS DISTINCT FROM period.purchase)
 THEN RETURN jsonb_build_object('error','duplicate'); END IF;

 ordinary_limit:=CASE WHEN period.kind='trial' THEN (policy->>'trialOrdinary')::integer ELSE (policy->>'premiumOrdinary')::integer END;
 grade_limit:=CASE WHEN period.kind='trial' THEN (policy->>'trialGrades')::integer ELSE (policy->>'premiumGrades')::integer END;
 user_limit:=CASE WHEN period.kind='trial' THEN (policy->>'trialInr')::numeric ELSE (policy->>'premiumInr')::numeric END;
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
 IF day_cost+cost>least((policy->>'dailyInr')::numeric,5)
   OR month_cost+cost>(policy->>'monthlyInr')::numeric OR total_cost+cost>10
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
      AND (o.feature='rescue')=(p_feature='rescue') AND (o.completed_at IS NOT NULL OR o.reserved_until>now_at);
   IF delivered>=(CASE WHEN p_feature='rescue' THEN grade_limit ELSE ordinary_limit END) THEN
     RETURN jsonb_build_object('error','budget');
   END IF;
 END IF;
 reserve:=public.ai_gateway_reserve(p_student,p_owner,p_request,p_feature,p_task,p_model,p_kind,p_input,p_output,false);
 IF reserve ? 'attempt' THEN
   UPDATE public.ai_gateway_attempts SET account_usd=NULL,account_charge_is_free=false WHERE id=(reserve->>'attempt')::uuid
   RETURNING operation_id INTO op.id;
   UPDATE public.ai_gateway_operations SET allowance_kind=period.kind,allowance_start=period.begins,
     allowance_end=period.ends,allowance_purchase=period.purchase WHERE id=op.id;
 END IF;
 RETURN reserve;
END $$;

CREATE FUNCTION public.ai_openai_finance()
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH bounds AS (
   SELECT date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' AS begins,
     (date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')+interval '1 month') AT TIME ZONE 'Asia/Kolkata' AS ends
 ), realised AS (
   SELECT p.id, p.snapshot->>'planId' plan, p.amount, p.refunded_amount, p.fee,
     CASE WHEN p.state='charged_back' THEN p.amount-p.refunded_amount ELSE 0 END loss,
     greatest(extract(epoch FROM least(p.expires_at,b.ends)-greatest(p.starts_at,b.begins)),0) /
      nullif(extract(epoch FROM p.expires_at-p.starts_at),0) part
   FROM public.membership_purchases p CROSS JOIN bounds b
   WHERE p.captured_at IS NOT NULL AND p.starts_at<b.ends AND p.expires_at>b.begins
 ), inference AS (
   SELECT o.allowance_purchase, o.allowance_kind, sum(a.standard_inr) cost
   FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
   CROSS JOIN bounds b
   WHERE a.created_at>=b.begins AND a.created_at<b.ends AND a.model IN ('gpt-6-luna','gpt-6.1-terra')
     AND (a.dispatched_at IS NOT NULL OR a.completed_at IS NULL AND a.lease_until>now())
   GROUP BY 1,2
 ), plans AS (
   SELECT r.plan,count(*) purchases,round(sum(r.amount*r.part)/100,2) gross_allocated_inr,
     round(sum((r.amount-r.refunded_amount-r.loss)*r.part)/100,2) revenue_before_tax_inr,
     round(sum(r.fee*r.part)/100,2) recorded_fees_inr,count(*) FILTER(WHERE r.fee IS NULL) missing_fees,
     round(coalesce(sum(i.cost),0),4) inference_inr
   FROM realised r LEFT JOIN inference i ON i.allowance_purchase=r.id GROUP BY r.plan
 )
 SELECT jsonb_build_object('plans',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY plan) FROM plans p),'[]'),
  'isTestMode',true,'subsidyInr',coalesce((SELECT sum(cost) FROM inference WHERE allowance_kind IN ('trial','grant')),0),
  'inrToday',coalesce((SELECT sum(a.standard_inr) FROM public.ai_gateway_attempts a
    WHERE a.model IN ('gpt-6-luna','gpt-6.1-terra') AND a.created_at>=date_trunc('day',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
    AND (a.dispatched_at IS NOT NULL OR a.completed_at IS NULL AND a.lease_until>now())),0),
  'inrMonth',coalesce((SELECT sum(cost) FROM inference),0),
  'timeouts', (SELECT count(*) FROM public.ai_gateway_attempts a CROSS JOIN bounds b
    WHERE a.model IN ('gpt-6-luna','gpt-6.1-terra') AND a.created_at>=b.begins AND a.status='timeout'))
$$;

CREATE FUNCTION public.ai_openai_student_usage(p_student uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH period AS (SELECT * FROM lockdin_private.ai_openai_period(p_student,now())),
 controls AS (SELECT settings->'paidControls' p FROM public.ai_gateway_config WHERE singleton)
 SELECT jsonb_build_object('tier',b.kind,'resetAt',b.ends,'usage',jsonb_build_object('study',
   count(*) FILTER(WHERE o.feature<>'rescue'),'rescue',count(*) FILTER(WHERE o.feature='rescue')),
   'targets', jsonb_build_object('study',c.p->(CASE WHEN b.kind='trial' THEN 'trialOrdinary' ELSE 'premiumOrdinary' END),
     'rescue',c.p->(CASE WHEN b.kind='trial' THEN 'trialGrades' ELSE 'premiumGrades' END)),
   'spendCapInr',c.p->(CASE WHEN b.kind='trial' THEN 'trialInr' ELSE 'premiumInr' END),
   'spentInr',coalesce((SELECT sum(a.standard_inr)
     FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations s ON s.id=a.operation_id
     WHERE s.student_id=p_student AND s.allowance_kind=b.kind AND s.allowance_start=b.begins
       AND s.allowance_purchase IS NOT DISTINCT FROM b.purchase
       AND a.model IN ('gpt-6-luna','gpt-6.1-terra')
       AND (a.dispatched_at IS NOT NULL OR a.completed_at IS NULL AND a.lease_until>now())),0),
   'configuredEnforce',true)
 FROM period b CROSS JOIN controls c LEFT JOIN public.ai_gateway_operations o ON o.student_id=p_student
   AND o.allowance_kind=b.kind AND o.allowance_start=b.begins AND o.allowance_purchase IS NOT DISTINCT FROM b.purchase
   AND o.completed_at IS NOT NULL
 GROUP BY b.kind,b.begins,b.ends,b.purchase,c.p
$$;

CREATE FUNCTION public.ai_openai_dispatch(p_attempt uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE setting jsonb; held record; current_period record;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
 SELECT settings INTO setting FROM public.ai_gateway_config WHERE singleton;
 SELECT a.task,a.model,o.student_id,o.allowance_kind,o.allowance_start,o.allowance_purchase
 INTO held FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
 WHERE a.id=p_attempt AND a.model IN ('gpt-6-luna','gpt-6.1-terra');
 IF NOT FOUND OR (setting->>'pause')::boolean OR setting->'disabledModels' ? held.model
   OR coalesce((setting->'tasks'->held.task->>'enabled')::boolean,true)=false THEN RETURN false; END IF;
 SELECT * INTO current_period FROM lockdin_private.ai_openai_period(held.student_id,clock_timestamp());
 IF NOT FOUND OR current_period.kind IS DISTINCT FROM held.allowance_kind
   OR current_period.begins IS DISTINCT FROM held.allowance_start
   OR current_period.purchase IS DISTINCT FROM held.allowance_purchase THEN RETURN false; END IF;
 RETURN public.ai_gateway_dispatch(p_attempt);
END $$;

CREATE FUNCTION public.ai_openai_finish(p_attempt uuid,p_status text,p_http integer,p_latency integer,p_usage jsonb)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE reserved numeric; observed numeric; config jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
 SELECT standard_inr INTO reserved FROM public.ai_gateway_attempts
   WHERE id=p_attempt AND completed_at IS NULL AND model IN ('gpt-6-luna','gpt-6.1-terra');
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM public.ai_gateway_finish(p_attempt,p_status,p_http,p_latency,p_usage);
 UPDATE public.ai_gateway_attempts SET account_usd=standard_usd
   WHERE id=p_attempt AND completed_at IS NOT NULL AND account_usd IS NULL RETURNING standard_inr INTO observed;
 IF observed>reserved THEN
   UPDATE public.ai_gateway_config SET settings=jsonb_set(settings,'{pause}','true') WHERE singleton
      AND NOT (settings->>'pause')::boolean RETURNING settings INTO config;
   IF FOUND THEN INSERT INTO public.ai_gateway_audit(actor,action,settings)
      VALUES('system','provider_usage_above_reservation',config); END IF;
 END IF;
END $$;

REVOKE ALL ON FUNCTION lockdin_private.ai_openai_period(uuid,timestamptz),
 public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer),
 public.ai_openai_student_usage(uuid), public.ai_openai_dispatch(uuid), public.ai_openai_finance(),
 public.ai_openai_finish(uuid,text,integer,integer,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.ai_openai_period(uuid,timestamptz),
 public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer),
 public.ai_openai_student_usage(uuid), public.ai_openai_dispatch(uuid), public.ai_openai_finance(),
 public.ai_openai_finish(uuid,text,integer,integer,jsonb) TO service_role;
