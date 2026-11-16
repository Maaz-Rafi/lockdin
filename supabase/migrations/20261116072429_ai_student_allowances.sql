CREATE TABLE public.ai_openai_student_allowances (
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_kind text NOT NULL CHECK (period_kind IN ('paid','grant','trial')),
  period_start timestamptz NOT NULL,
  purchase_id uuid REFERENCES public.membership_purchases(id),
  expires_at timestamptz NOT NULL CHECK (expires_at > period_start),
  ordinary integer CHECK (ordinary BETWEEN 0 AND 10000),
  grades integer CHECK (grades BETWEEN 0 AND 10000),
  spend_inr numeric(10,2) CHECK (spend_inr BETWEEN 0 AND 10),
  bonus_credits integer NOT NULL DEFAULT 0 CHECK (bonus_credits BETWEEN 0 AND 10000),
  bonus_tokens integer NOT NULL DEFAULT 0 CHECK (bonus_tokens BETWEEN 0 AND 1000000),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (student_id,period_kind,period_start)
);
ALTER TABLE public.ai_openai_student_allowances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_openai_student_allowances FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.ai_openai_student_allowances TO service_role;

ALTER TABLE public.ai_gateway_operations
 ADD COLUMN allowance_source text NOT NULL DEFAULT 'included' CHECK (allowance_source IN ('included','credit','tokens')),
 ADD COLUMN allowance_revision uuid;
ALTER TABLE public.ai_gateway_attempts ADD COLUMN uses_bonus_tokens boolean NOT NULL DEFAULT false;

CREATE FUNCTION lockdin_private.ai_openai_override(p_student uuid,p_now timestamptz)
RETURNS public.ai_openai_student_allowances
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT a FROM public.ai_openai_student_allowances a
 JOIN lockdin_private.ai_openai_period(p_student,p_now) p
  ON a.period_kind=p.kind AND a.period_start=p.begins AND a.purchase_id IS NOT DISTINCT FROM p.purchase
 WHERE a.student_id=p_student AND a.expires_at>p_now AND p.ends>p_now
$$;

CREATE FUNCTION public.ai_openai_save_allowance(p_actor text,p_student uuid,p_update jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE p record; current jsonb; saved jsonb; stamp timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
 stamp:=clock_timestamp();
 SELECT * INTO p FROM lockdin_private.ai_openai_period(p_student,stamp);
 IF NOT FOUND OR p_student IS NULL OR p.ends<=stamp THEN RETURN false; END IF;
 SELECT to_jsonb(a) INTO current FROM public.ai_openai_student_allowances a
  WHERE student_id=p_student AND period_kind=p.kind AND period_start=p.begins;
 IF p_update IS NULL THEN
   DELETE FROM public.ai_openai_student_allowances WHERE student_id=p_student AND period_kind=p.kind AND period_start=p.begins;
 ELSE
   INSERT INTO public.ai_openai_student_allowances AS a
     (student_id,period_kind,period_start,purchase_id,expires_at,ordinary,grades,spend_inr,bonus_credits,bonus_tokens)
   VALUES(p_student,p.kind,p.begins,p.purchase,p.ends,(p_update->>'ordinary')::integer,(p_update->>'grades')::integer,
     (p_update->>'spendInr')::numeric,(p_update->>'bonusCredits')::integer,(p_update->>'bonusTokens')::integer)
   ON CONFLICT(student_id,period_kind,period_start) DO UPDATE SET
     purchase_id=excluded.purchase_id,expires_at=excluded.expires_at,ordinary=excluded.ordinary,grades=excluded.grades,
     spend_inr=excluded.spend_inr,bonus_credits=excluded.bonus_credits,bonus_tokens=excluded.bonus_tokens,
     revision=gen_random_uuid() RETURNING to_jsonb(a) INTO saved;
 END IF;
 INSERT INTO public.ai_gateway_audit(actor,action,settings)
 VALUES(p_actor,CASE WHEN p_update IS NULL THEN 'student_allowance_revoked' ELSE 'student_allowance_saved' END,
  jsonb_build_object('student',p_student,'before',current,'after',saved));
 RETURN true;
END $$;

CREATE FUNCTION lockdin_private.ai_openai_bonus_usage(p_student uuid,p_kind text,p_start timestamptz,p_purchase uuid,p_now timestamptz)
RETURNS bigint LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT coalesce(sum(CASE WHEN a.exact_usage AND a.total_tokens IS NOT NULL THEN a.total_tokens
                          ELSE a.estimated_input::bigint+a.estimated_output END),0)::bigint
 FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
 WHERE o.student_id=p_student AND o.allowance_kind=p_kind AND o.allowance_start=p_start
  AND o.allowance_purchase IS NOT DISTINCT FROM p_purchase AND a.uses_bonus_tokens
  AND (a.dispatched_at IS NOT NULL OR a.completed_at IS NULL AND a.lease_until>p_now)
$$;

CREATE FUNCTION public.ai_openai_student_allowance(p_student uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object('expiresAt',p.ends,'override',to_jsonb(a)-ARRAY['student_id','purchase_id','revision'],
  'usedBonusTokens',lockdin_private.ai_openai_bonus_usage(p_student,p.kind,p.begins,p.purchase,now()),
  'usedBonusCredits',(SELECT count(*) FROM public.ai_gateway_operations o
    WHERE o.student_id=p_student AND o.allowance_kind=p.kind AND o.allowance_start=p.begins
      AND o.allowance_purchase IS NOT DISTINCT FROM p.purchase AND o.allowance_source='credit'
      AND (o.completed_at IS NOT NULL OR o.reserved_until>now())))
 FROM lockdin_private.ai_openai_period(p_student,now()) p
 LEFT JOIN LATERAL lockdin_private.ai_openai_override(p_student,now()) a ON a.student_id=p_student
 WHERE p_student IS NOT NULL AND p.ends>now()
$$;

REVOKE ALL ON FUNCTION lockdin_private.ai_openai_override(uuid,timestamptz),
 lockdin_private.ai_openai_bonus_usage(uuid,text,timestamptz,uuid,timestamptz),
 public.ai_openai_student_allowance(uuid),public.ai_openai_save_allowance(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.ai_openai_override(uuid,timestamptz),
 lockdin_private.ai_openai_bonus_usage(uuid,text,timestamptz,uuid,timestamptz),
 public.ai_openai_student_allowance(uuid),public.ai_openai_save_allowance(text,uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.ai_openai_reserve(p_student uuid,p_owner text,p_request uuid,p_feature text,p_task text,
 p_model text,p_kind text,p_input integer,p_output integer) RETURNS jsonb
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE cfg jsonb; policy jsonb; period record; price public.ai_gateway_pricing;
  adjustment public.ai_openai_student_allowances; source text:='included'; used_credits integer;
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

CREATE OR REPLACE FUNCTION public.ai_openai_dispatch(p_attempt uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE setting jsonb; held record; current_period record; adjustment public.ai_openai_student_allowances;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
 SELECT settings INTO setting FROM public.ai_gateway_config WHERE singleton;
 SELECT a.task,a.model,o.student_id,o.allowance_kind,o.allowance_start,o.allowance_purchase,o.allowance_revision
 INTO held FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
 WHERE a.id=p_attempt AND a.model IN ('gpt-6-luna','gpt-6.1-terra');
 IF NOT FOUND OR (setting->>'pause')::boolean OR setting->'disabledModels' ? held.model
   OR coalesce((setting->'tasks'->held.task->>'enabled')::boolean,true)=false THEN RETURN false; END IF;
 SELECT * INTO current_period FROM lockdin_private.ai_openai_period(held.student_id,clock_timestamp());
 IF NOT FOUND OR current_period.kind IS DISTINCT FROM held.allowance_kind
   OR current_period.begins IS DISTINCT FROM held.allowance_start
   OR current_period.purchase IS DISTINCT FROM held.allowance_purchase THEN RETURN false; END IF;
 IF held.student_id IS NOT NULL THEN
   adjustment:=lockdin_private.ai_openai_override(held.student_id,clock_timestamp());
   IF adjustment.revision IS DISTINCT FROM held.allowance_revision THEN RETURN false; END IF;
 END IF;
 RETURN public.ai_gateway_dispatch(p_attempt);
END $$;

CREATE OR REPLACE FUNCTION public.ai_openai_student_usage(p_student uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH period AS (SELECT * FROM lockdin_private.ai_openai_period(p_student,now())),
 controls AS (SELECT settings->'paidControls' p FROM public.ai_gateway_config WHERE singleton)
 SELECT jsonb_build_object('tier',b.kind,'resetAt',b.ends,'usage',jsonb_build_object('study',
   count(*) FILTER(WHERE o.feature<>'rescue'),'rescue',count(*) FILTER(WHERE o.feature='rescue')),
   'targets', jsonb_build_object('study',coalesce(to_jsonb(a.ordinary),c.p->(CASE WHEN b.kind='trial' THEN 'trialOrdinary' ELSE 'premiumOrdinary' END)),
     'rescue',coalesce(to_jsonb(a.grades),c.p->(CASE WHEN b.kind='trial' THEN 'trialGrades' ELSE 'premiumGrades' END))),
   'spendCapInr',coalesce(to_jsonb(a.spend_inr),c.p->(CASE WHEN b.kind='trial' THEN 'trialInr' ELSE 'premiumInr' END)),
   'spentInr',coalesce((SELECT sum(a.standard_inr)
     FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations s ON s.id=a.operation_id
     WHERE s.student_id=p_student AND s.allowance_kind=b.kind AND s.allowance_start=b.begins
       AND s.allowance_purchase IS NOT DISTINCT FROM b.purchase
       AND a.model IN ('gpt-6-luna','gpt-6.1-terra')
       AND (a.dispatched_at IS NOT NULL OR a.completed_at IS NULL AND a.lease_until>now())),0),
   'configuredEnforce',true)
 FROM period b CROSS JOIN controls c
 LEFT JOIN LATERAL lockdin_private.ai_openai_override(p_student,now()) a ON a.student_id=p_student
 LEFT JOIN public.ai_gateway_operations o ON o.student_id=p_student
   AND o.allowance_kind=b.kind AND o.allowance_start=b.begins AND o.allowance_purchase IS NOT DISTINCT FROM b.purchase
   AND o.completed_at IS NOT NULL
 GROUP BY b.kind,b.begins,b.ends,b.purchase,c.p,a.ordinary,a.grades,a.spend_inr
$$;
