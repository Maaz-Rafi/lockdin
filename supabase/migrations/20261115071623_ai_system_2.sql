CREATE TABLE public.ai_gateway_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  settings jsonb NOT NULL
);
INSERT INTO public.ai_gateway_config(settings) VALUES ('{
  "enforce":false,"pause":false,"fallback":true,"disabledModels":[],"tasks":{},
  "tier":"unverified","fx":null,"fxAt":null,"maxConcurrent":4,"maxInput":65000,
  "maxOutput":16000,"thresholds":[50,75,90,100],"rules":[
    {"scope":"premium","feature":"study","window":"month","operations":60},
    {"scope":"premium","feature":"rescue","window":"month","operations":4},
    {"scope":"trial","feature":"study","window":"campaign","operations":30},
    {"scope":"trial","feature":"rescue","window":"campaign","operations":2},
    {"scope":"admin","window":"day","attempts":24}
  ]}');
CREATE TABLE public.ai_gateway_pricing (
  model text NOT NULL,
  effective_at timestamptz NOT NULL,
  input_rate numeric NOT NULL CHECK(input_rate>=0),
  output_rate numeric NOT NULL CHECK(output_rate>=0),
  cached_rate numeric NOT NULL CHECK(cached_rate>=0),
  source text NOT NULL,
  verified_on date NOT NULL,
  PRIMARY KEY(model,effective_at)
);
INSERT INTO public.ai_gateway_pricing VALUES
 ('gemini-3.5-flash-lite','2026-07-21 00:00Z',0.30,2.50,0.03,'https://ai.google.dev/gemini-api/docs/pricing','2026-11-15'),
 ('gemini-3.8-flash','2026-01-01 00:00Z',0.75,3.75,0.075,'https://ai.google.dev/gemini-api/docs/pricing','2026-11-15'),
 ('gemini-3.8-flash','2027-01-01 00:00Z',1.50,7.50,0.15,'https://ai.google.dev/gemini-api/docs/pricing','2026-11-15');
CREATE TABLE public.ai_gateway_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner text NOT NULL,
  student_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  request_id uuid NOT NULL,
  feature text NOT NULL,
  tier text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reserved_until timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE(owner,feature,request_id)
);
CREATE INDEX ai_gateway_operations_period ON public.ai_gateway_operations(owner,feature,created_at);
CREATE TABLE public.ai_gateway_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_id uuid NOT NULL REFERENCES public.ai_gateway_operations(id) ON DELETE CASCADE,
  task text NOT NULL,
  model text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('primary','fallback','repair')),
  created_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz NOT NULL DEFAULT now()+interval '3 minutes',
  dispatched_at timestamptz,
  completed_at timestamptz,
  status text NOT NULL DEFAULT 'reserved',
  http_status integer,
  latency_ms integer,
  estimated_input integer NOT NULL,
  estimated_output integer NOT NULL,
  input_tokens integer,
  visible_tokens integer,
  thinking_tokens integer,
  cached_tokens integer,
  total_tokens integer,
  exact_usage boolean NOT NULL DEFAULT false,
  shadow_exceeded boolean NOT NULL,
  pricing_at timestamptz,
  standard_usd numeric,
  account_usd numeric,
  standard_inr numeric,
  fx numeric,
  account_charge_is_free boolean NOT NULL DEFAULT false,
  FOREIGN KEY(model,pricing_at) REFERENCES public.ai_gateway_pricing(model,effective_at)
);
CREATE INDEX ai_gateway_attempts_recent ON public.ai_gateway_attempts(created_at);
CREATE INDEX ai_gateway_attempts_operation ON public.ai_gateway_attempts(operation_id,created_at);
CREATE TABLE public.ai_gateway_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  action text NOT NULL,
  settings jsonb NOT NULL
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ai_gateway_config','ai_gateway_pricing','ai_gateway_operations','ai_gateway_attempts','ai_gateway_audit'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO service_role',t);
  END LOOP;
END $$;

CREATE FUNCTION lockdin_private.ai_gateway_access(p_student uuid)
RETURNS TABLE(tier text,campaign_start timestamptz,campaign_end timestamptz)
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT CASE WHEN p_student IS NULL THEN 'admin'
   WHEN coalesce((m->>'approved')::boolean,false)=false THEN 'denied'
   WHEN m->>'paidUntil' IS NOT NULL OR m->>'grantUntil' IS NOT NULL THEN 'premium'
   WHEN jsonb_typeof(m->'trial')='object' THEN 'trial' ELSE 'free' END,
   (m->'trial'->>'startsAt')::timestamptz,(m->'trial'->>'expiresAt')::timestamptz
 FROM (SELECT lockdin_private.membership_state(p_student) m) s
$$;

CREATE FUNCTION public.ai_gateway_reserve(p_student uuid,p_owner text,p_request uuid,p_feature text,p_task text,
  p_model text,p_kind text,p_input integer,p_output integer,p_enforce boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE cfg jsonb; access record; op public.ai_gateway_operations;
  price public.ai_gateway_pricing; rule jsonb; window_start timestamptz; window_end timestamptz;
  utc_now timestamptz := clock_timestamp(); ist timestamp := utc_now AT TIME ZONE 'Asia/Kolkata';
  answer uuid; denied boolean := false; rule_denied boolean; cost numeric; fx numeric;
  account_free boolean; matching_owner text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
  SELECT settings INTO cfg FROM public.ai_gateway_config WHERE singleton;
  SELECT * INTO access FROM lockdin_private.ai_gateway_access(p_student);
  IF access.tier='denied' OR (p_student IS NOT NULL AND p_owner<>p_student::text)
    THEN RETURN jsonb_build_object('error','access'); END IF;
  IF (cfg->>'pause')::boolean OR coalesce((cfg->'tasks'->p_task->>'enabled')::boolean,true)=false
    OR cfg->'disabledModels' ? p_model
    OR (p_kind='fallback' AND NOT (cfg->>'fallback')::boolean)
    THEN RETURN jsonb_build_object('error','paused'); END IF;
  IF p_input<1 OR p_output<1 OR p_input>(cfg->>'maxInput')::integer OR p_output>(cfg->>'maxOutput')::integer
    THEN RETURN jsonb_build_object('error','size'); END IF;
  SELECT * INTO price FROM public.ai_gateway_pricing WHERE model=p_model AND effective_at<=utc_now
    ORDER BY effective_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','unpriced'); END IF;
  cost := (p_input*price.input_rate+p_output*price.output_rate)/1000000;
  fx := (cfg->>'fx')::numeric;
  account_free := cfg->>'tier'='free';
  SELECT * INTO op FROM public.ai_gateway_operations WHERE owner=p_owner AND feature=p_feature AND request_id=p_request;
  IF op.completed_at IS NOT NULL THEN RETURN jsonb_build_object('error','completed'); END IF;
  IF op.id IS NOT NULL AND EXISTS (SELECT FROM public.ai_gateway_attempts a WHERE a.operation_id=op.id
    AND a.completed_at IS NULL AND a.lease_until>utc_now)
    THEN RETURN jsonb_build_object('error','duplicate'); END IF;
  IF p_feature='evaluation' AND (SELECT count(*) FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
     WHERE o.feature='evaluation' AND (a.dispatched_at IS NOT NULL OR a.lease_until>utc_now) AND a.status<>'cancelled_before_dispatch')>=40
    THEN RETURN jsonb_build_object('error','budget'); END IF;
  IF (SELECT count(*) FROM public.ai_gateway_attempts a WHERE a.completed_at IS NULL AND a.lease_until>utc_now)
    >=(cfg->>'maxConcurrent')::integer THEN denied := true; END IF;

  FOR rule IN SELECT value FROM jsonb_array_elements(cfg->'rules') LOOP
    IF (rule ? 'scope' AND rule->>'scope'<>access.tier)
      OR (rule ? 'feature' AND rule->>'feature'<>p_feature)
      OR (rule ? 'model' AND rule->>'model'<>p_model) THEN CONTINUE; END IF;
    matching_owner := CASE WHEN rule ? 'scope' THEN p_owner END;
    window_start := CASE rule->>'window'
      WHEN 'minute' THEN date_trunc('minute',utc_now)
      WHEN 'hour' THEN date_trunc('hour',utc_now)
      WHEN 'day' THEN date_trunc('day',ist) AT TIME ZONE 'Asia/Kolkata'
      WHEN 'month' THEN date_trunc('month',ist) AT TIME ZONE 'Asia/Kolkata'
      WHEN 'campaign' THEN access.campaign_start END;
    window_end := CASE WHEN rule->>'window'='campaign' THEN access.campaign_end END;
    IF window_start IS NULL THEN CONTINUE; END IF;
    IF rule ? 'operations' AND (SELECT count(*) FROM public.ai_gateway_operations o
      WHERE o.created_at>=window_start AND (window_end IS NULL OR o.created_at<window_end)
        AND (matching_owner IS NULL OR (o.owner=matching_owner AND o.tier=access.tier))
        AND (NOT (rule ? 'feature') OR o.feature=p_feature)
        AND (o.completed_at IS NOT NULL OR o.reserved_until>utc_now)
        AND o.id IS DISTINCT FROM op.id) >= (rule->>'operations')::integer THEN denied := true; END IF;
    SELECT count(*)+1>coalesce((rule->>'attempts')::numeric,'Infinity'::numeric)
       OR coalesce(sum(coalesce(a.input_tokens,a.estimated_input)),0)+p_input>coalesce((rule->>'input')::numeric,'Infinity'::numeric)
       OR coalesce(sum(CASE WHEN a.exact_usage THEN coalesce(a.visible_tokens,0)+coalesce(a.thinking_tokens,0)
                            ELSE a.estimated_output END),0)+p_output>coalesce((rule->>'output')::numeric,'Infinity'::numeric)
       OR coalesce(sum(a.standard_usd),0)+cost>coalesce((rule->>'usd')::numeric,'Infinity'::numeric)
    INTO rule_denied FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
    WHERE a.created_at>=window_start AND (window_end IS NULL OR a.created_at<window_end)
      AND a.status<>'cancelled_before_dispatch'
      AND (a.dispatched_at IS NOT NULL OR a.lease_until>utc_now)
      AND (matching_owner IS NULL OR (o.owner=matching_owner AND o.tier=access.tier))
      AND (NOT (rule ? 'feature') OR o.feature=p_feature)
      AND (NOT (rule ? 'model') OR a.model=p_model);
    denied := denied OR rule_denied;
  END LOOP;
  IF denied AND p_enforce AND (cfg->>'enforce')::boolean THEN RETURN jsonb_build_object('error','budget'); END IF;

  INSERT INTO public.ai_gateway_operations(owner,student_id,request_id,feature,tier,reserved_until)
    VALUES(p_owner,p_student,p_request,p_feature,access.tier,utc_now+interval '3 minutes')
    ON CONFLICT(owner,feature,request_id) DO UPDATE SET reserved_until=excluded.reserved_until
    RETURNING * INTO op;
  INSERT INTO public.ai_gateway_attempts(operation_id,task,model,kind,estimated_input,estimated_output,
    shadow_exceeded,pricing_at,standard_usd,account_usd,standard_inr,fx,account_charge_is_free)
    VALUES(op.id,p_task,p_model,p_kind,p_input,p_output,denied,price.effective_at,cost,
        CASE WHEN account_free THEN 0 END,cost*fx,fx,account_free)
    RETURNING id INTO answer;
  RETURN jsonb_build_object('attempt',answer,'shadowExceeded',denied);
END $$;

CREATE FUNCTION public.ai_gateway_dispatch(p_attempt uuid) RETURNS boolean
LANGUAGE sql SET search_path='' AS $$
 WITH updated AS (UPDATE public.ai_gateway_attempts SET dispatched_at=clock_timestamp(),status='dispatched'
   WHERE id=p_attempt AND dispatched_at IS NULL AND completed_at IS NULL AND lease_until>now() RETURNING id)
 SELECT EXISTS(SELECT FROM updated)
$$;

CREATE FUNCTION public.ai_gateway_finish(p_attempt uuid,p_status text,p_http integer,p_latency integer,p_usage jsonb)
RETURNS void LANGUAGE sql SET search_path='' AS $$
 WITH observed AS (SELECT
    (p_usage->>'input')::integer input,(p_usage->>'visible')::integer visible,
    (p_usage->>'thinking')::integer thinking,(p_usage->>'cached')::integer cached,
    (p_usage->>'total')::integer total,(p_usage->>'exact')::boolean AS measured
 ), calculated AS (
  SELECT a.id,x.*, CASE
    WHEN a.dispatched_at IS NULL THEN 0
    WHEN x.measured THEN ((x.input-coalesce(x.cached,0))*p.input_rate+coalesce(x.cached,0)*p.cached_rate
      +(coalesce(x.visible,0)+coalesce(x.thinking,0))*p.output_rate)/1000000
    ELSE a.standard_usd END AS cost
  FROM public.ai_gateway_attempts a CROSS JOIN observed x
    JOIN public.ai_gateway_pricing p ON (p.model,p.effective_at)=(a.model,a.pricing_at)
  WHERE a.id=p_attempt AND a.completed_at IS NULL
 )
 UPDATE public.ai_gateway_attempts a SET
  completed_at=clock_timestamp(),status=CASE WHEN a.dispatched_at IS NULL THEN 'cancelled_before_dispatch' ELSE p_status END,
  http_status=p_http,latency_ms=p_latency,input_tokens=c.input,visible_tokens=c.visible,
  thinking_tokens=c.thinking,cached_tokens=c.cached,total_tokens=c.total,
  exact_usage=coalesce(c.measured,false),standard_usd=c.cost,standard_inr=c.cost*a.fx
 FROM calculated c WHERE a.id=c.id AND a.completed_at IS NULL;
 UPDATE public.ai_gateway_operations o SET reserved_until=now()
 WHERE o.id=(SELECT operation_id FROM public.ai_gateway_attempts WHERE id=p_attempt) AND o.completed_at IS NULL
   AND NOT EXISTS(SELECT FROM public.ai_gateway_attempts a WHERE a.operation_id=o.id
      AND (a.status='success' OR (a.completed_at IS NULL AND a.lease_until>now())))
$$;

CREATE FUNCTION public.ai_gateway_complete(p_owner text,p_feature text,p_request uuid) RETURNS void
LANGUAGE sql SET search_path='' AS $$
 UPDATE public.ai_gateway_operations SET completed_at=clock_timestamp()
 WHERE owner=p_owner AND feature=p_feature AND request_id=p_request AND completed_at IS NULL
   AND EXISTS (SELECT FROM public.ai_gateway_attempts a WHERE a.operation_id=ai_gateway_operations.id AND a.status='success')
$$;

CREATE FUNCTION public.ai_gateway_save(p_actor text,p_settings jsonb) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('ai-gateway-reserve',0));
  UPDATE public.ai_gateway_config SET settings=p_settings WHERE singleton;
  INSERT INTO public.ai_gateway_audit(actor,action,settings) VALUES(p_actor,'configuration',p_settings);
END $$;

REVOKE ALL ON FUNCTION lockdin_private.ai_gateway_access(uuid),
 public.ai_gateway_reserve(uuid,text,uuid,text,text,text,text,integer,integer,boolean),
 public.ai_gateway_dispatch(uuid),public.ai_gateway_finish(uuid,text,integer,integer,jsonb),
 public.ai_gateway_complete(text,text,uuid),public.ai_gateway_save(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.ai_gateway_access(uuid),
 public.ai_gateway_reserve(uuid,text,uuid,text,text,text,text,integer,integer,boolean),
 public.ai_gateway_dispatch(uuid),public.ai_gateway_finish(uuid,text,integer,integer,jsonb),
 public.ai_gateway_complete(text,text,uuid),public.ai_gateway_save(text,jsonb) TO service_role;

CREATE FUNCTION public.ai_gateway_student_usage(p_student uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH access AS (SELECT * FROM lockdin_private.ai_gateway_access(p_student)),
 bounds AS (
   SELECT tier,CASE WHEN tier='trial' THEN campaign_start ELSE date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' END AS begins,
     CASE WHEN tier='trial' THEN campaign_end ELSE (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')+interval '1 month') AT TIME ZONE 'Asia/Kolkata' END AS ends
   FROM access
 )
 SELECT jsonb_build_object('tier',b.tier,'resetAt',b.ends,'usage',(
   SELECT coalesce(jsonb_object_agg(feature,used),'{}') FROM (
     SELECT feature,count(*) used FROM public.ai_gateway_operations o
     WHERE o.student_id=p_student AND o.tier=b.tier AND o.completed_at IS NOT NULL AND o.created_at>=b.begins GROUP BY feature
   ) grouped
 ),'targets',(
   SELECT coalesce(jsonb_object_agg(r->>'feature',(r->>'operations')::int),'{}')
   FROM public.ai_gateway_config c CROSS JOIN LATERAL jsonb_array_elements(c.settings->'rules') r
   WHERE r->>'scope'=b.tier AND r->>'window'=CASE WHEN b.tier='trial' THEN 'campaign' ELSE 'month' END
     AND r ? 'feature' AND r ? 'operations'
 ),'configuredEnforce',(SELECT (settings->>'enforce')::boolean FROM public.ai_gateway_config WHERE singleton))
 FROM bounds b
$$;

CREATE FUNCTION public.ai_gateway_overview(p_student uuid DEFAULT null)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH calls AS MATERIALIZED (
   SELECT a.*,o.student_id,o.feature FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id
   WHERE a.created_at>=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
     AND a.dispatched_at IS NOT NULL AND (p_student IS NULL OR o.student_id=p_student)
 ), grouped AS (
   SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS usage_day,model,feature,count(*) calls,
     sum(standard_usd) usd,sum(standard_inr) inr
   FROM calls GROUP BY 1,2,3
 ), students AS (
   SELECT student_id,count(*) calls,sum(coalesce(input_tokens,estimated_input)) input,
     sum(CASE WHEN exact_usage THEN coalesce(visible_tokens,0)+coalesce(thinking_tokens,0) ELSE estimated_output END) output,
     sum(standard_usd) usd,max(created_at) last_used
   FROM calls WHERE student_id IS NOT NULL GROUP BY student_id ORDER BY calls DESC LIMIT 350
 )
 SELECT jsonb_build_object(
   'monthCalls',count(*),
   'todayCalls',count(*) FILTER(WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date=(now() AT TIME ZONE 'Asia/Kolkata')::date),
   'input',coalesce(sum(coalesce(input_tokens,estimated_input)),0),
   'billedOutput',coalesce(sum(CASE WHEN exact_usage THEN coalesce(visible_tokens,0)+coalesce(thinking_tokens,0) ELSE estimated_output END),0),
   'standardUsd',coalesce(sum(standard_usd),0),'standardInr',sum(standard_inr),'accountEstimateUsd',CASE WHEN count(*)=count(account_usd) THEN sum(account_usd) END,
   'confirmedUsd',null,'students',count(DISTINCT student_id),'failed',count(*) FILTER(WHERE completed_at IS NOT NULL AND status<>'success'),
   'fallbacks',count(*) FILTER(WHERE kind='fallback'),'shadowExceeded',count(*) FILTER(WHERE shadow_exceeded),
   'estimatedCalls',count(*) FILTER(WHERE NOT exact_usage),
   'reservations',(SELECT count(*) FROM public.ai_gateway_attempts WHERE completed_at IS NULL AND lease_until>now()),
   'expiredDispatched',(SELECT count(*) FROM calls WHERE completed_at IS NULL AND lease_until<=now()),
   'groups',coalesce((SELECT jsonb_agg(to_jsonb(grouped) ORDER BY usage_day DESC) FROM grouped),'[]'),
   'studentUsage',coalesce((SELECT jsonb_agg(to_jsonb(students) ORDER BY calls DESC) FROM students),'[]'),
   'recent',coalesce((SELECT jsonb_agg(to_jsonb(recent) ORDER BY created_at DESC) FROM (
     SELECT task,model,kind,feature,status,http_status,latency_ms,created_at,exact_usage,input_tokens,visible_tokens,
       thinking_tokens,cached_tokens,standard_usd,shadow_exceeded FROM calls ORDER BY created_at DESC LIMIT 50
   ) recent),'[]')
 ) FROM calls
$$;

CREATE FUNCTION public.ai_gateway_add_price(p_actor text,p_model text,p_effective timestamptz,
 p_input numeric,p_output numeric,p_cached numeric,p_source text)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF p_effective<=clock_timestamp() THEN RAISE EXCEPTION 'AI pricing changes must take effect in the future'; END IF;
 INSERT INTO public.ai_gateway_pricing VALUES (p_model,p_effective,p_input,p_output,p_cached,p_source,(now() AT TIME ZONE 'Asia/Kolkata')::date);
 INSERT INTO public.ai_gateway_audit(actor,action,settings) VALUES(p_actor,'pricing',
   jsonb_build_object('model',p_model,'effectiveAt',p_effective,'input',p_input,'output',p_output,'cached',p_cached,'source',p_source));
END $$;
REVOKE ALL ON FUNCTION public.ai_gateway_student_usage(uuid),public.ai_gateway_overview(uuid),
 public.ai_gateway_add_price(text,text,timestamptz,numeric,numeric,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ai_gateway_student_usage(uuid),public.ai_gateway_overview(uuid),
 public.ai_gateway_add_price(text,text,timestamptz,numeric,numeric,numeric,text) TO service_role;
