DO $$
DECLARE
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  req uuid:=gen_random_uuid(); blocked_req uuid:=gen_random_uuid();
  p uuid; stale uuid; outcome jsonb; cfg jsonb; expected numeric; current_rate numeric; u jsonb;
BEGIN
  IF has_table_privilege('authenticated','public.ai_gateway_attempts','SELECT')
    OR has_table_privilege('authenticated','public.ai_gateway_config','UPDATE')
    OR has_function_privilege('authenticated','public.ai_gateway_student_usage(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'AI usage authorization leaked';
  END IF;
  INSERT INTO auth.users(id,email,email_confirmed_at)
  VALUES (a,'ai-a@example.test',now()),(b,'ai-b@example.test',now()),(c,'ai-c@example.test',now());
  UPDATE public.profiles SET status='approved' WHERE id IN (a,b);
  UPDATE public.profiles SET status='suspended' WHERE id=c;
  INSERT INTO public.membership_grants(student_id,starts_at,expires_at,actor,reason)
  VALUES(a,now()-interval '1 day',now()+interval '30 days','fixture','AI tier fixture');
  UPDATE public.membership_campaign SET starts_at=now()-interval '1 day',expires_at=now()+interval '14 days',enabled=true;
  IF (SELECT tier FROM lockdin_private.ai_gateway_access(a))<>'premium'
     OR (SELECT tier FROM lockdin_private.ai_gateway_access(b))<>'trial'
     OR (SELECT tier FROM lockdin_private.ai_gateway_access(c))<>'denied' THEN
    RAISE EXCEPTION 'AI policy diverged from membership';
  END IF;
  SELECT settings INTO cfg FROM public.ai_gateway_config WHERE singleton;
  PERFORM public.ai_gateway_save('fixture',cfg||'{"rules":[{"scope":"premium","feature":"study","window":"month","operations":1}]}'::jsonb);
  outcome:=public.ai_gateway_reserve(a,a::text,req,'study','study-basic','gemini-3.8-flash','primary',1000,200,false);
  p:=(outcome->>'attempt')::uuid;
  IF p IS NULL OR (outcome->>'shadowExceeded')::boolean THEN RAISE EXCEPTION 'first reservation failed: %',outcome; END IF;
  IF public.ai_gateway_reserve(a,a::text,req,'study','study-basic','gemini-3.8-flash','primary',1000,200,false)->>'error'<>'duplicate'
  THEN RAISE EXCEPTION 'duplicate request was allowed'; END IF;
  IF NOT public.ai_gateway_dispatch(p) OR public.ai_gateway_dispatch(p) THEN RAISE EXCEPTION 'dispatch replay accepted'; END IF;
  PERFORM public.ai_gateway_finish(p,'success',200,900,'{"input":1000,"cached":200,"visible":100,"thinking":50,"total":1150,"exact":true}');
  PERFORM public.ai_gateway_finish(p,'failed',503,2000,'{}');
  SELECT (800*r.input_rate+200*r.cached_rate+150*r.output_rate)/1000000 INTO expected
  FROM public.ai_gateway_attempts e JOIN public.ai_gateway_pricing r ON (r.model,r.effective_at)=(e.model,e.pricing_at) WHERE e.id=p;
  IF NOT EXISTS(SELECT FROM public.ai_gateway_attempts WHERE id=p AND status='success' AND exact_usage AND standard_usd=expected)
  THEN RAISE EXCEPTION 'measured price or replay handling incorrect'; END IF;
  PERFORM public.ai_gateway_complete(a::text,'study',req);
  PERFORM public.ai_gateway_complete(a::text,'study',req);
  u:=public.ai_gateway_student_usage(a);
  IF (u->'usage'->>'study')::int IS DISTINCT FROM 1 OR (public.ai_gateway_student_usage(b)->'usage')<>'{}'::jsonb
  THEN RAISE EXCEPTION 'usage ownership or completed operation count failed'; END IF;
  outcome:=public.ai_gateway_reserve(a,a::text,blocked_req,'study','study-basic','gemini-3.8-flash','primary',1000,200,false);
  IF (outcome->>'shadowExceeded') IS DISTINCT FROM 'true' OR outcome->>'attempt' IS NULL THEN RAISE EXCEPTION 'shadow incorrectly blocked request'; END IF;
  PERFORM public.ai_gateway_finish((outcome->>'attempt')::uuid,'cancelled',null,0,'{}');
  PERFORM public.ai_gateway_save('fixture',(SELECT settings||'{"enforce":true}' FROM public.ai_gateway_config));
  IF public.ai_gateway_reserve(a,a::text,gen_random_uuid(),'study','study-basic','gemini-3.8-flash','primary',1000,200,true)->>'error'<>'budget'
  THEN RAISE EXCEPTION 'approved enforcement did not block request'; END IF;
  IF (public.ai_gateway_overview(a)->>'monthCalls')::int IS DISTINCT FROM 1
    OR (public.ai_gateway_overview(b)->>'monthCalls')::int IS DISTINCT FROM 0
  THEN RAISE EXCEPTION 'admin monthly grouping or student isolation failed'; END IF;
  SELECT output_rate INTO current_rate FROM public.ai_gateway_pricing
  WHERE model='gemini-3.8-flash' AND effective_at<='2027-01-02' ORDER BY effective_at DESC LIMIT 1;
  IF current_rate<>7.50 THEN RAISE EXCEPTION 'future effective price missing'; END IF;
  outcome:=public.ai_gateway_reserve(a,a::text,blocked_req,'study','study-basic','gemini-3.8-flash','primary',1000,200,false);
  stale:=(outcome->>'attempt')::uuid;
  IF NOT public.ai_gateway_dispatch(stale) THEN RAISE EXCEPTION 'test dispatch failed'; END IF;
  UPDATE public.ai_gateway_attempts SET lease_until=now()-interval '1 second' WHERE id=stale;
  outcome:=public.ai_gateway_reserve(a,a::text,blocked_req,'study','study-basic','gemini-3.8-flash','fallback',1000,200,false);
  IF outcome->>'attempt' IS NULL OR (public.ai_gateway_overview(a)->>'expiredDispatched')::int IS DISTINCT FROM 1
  THEN RAISE EXCEPTION 'stale lease recovery erased usage or blocked the retry'; END IF;
  PERFORM public.ai_gateway_finish(stale,'timeout',null,1200,'{}');
  PERFORM public.ai_gateway_finish(stale,'success',200,100,'{"input":1,"visible":1,"total":2,"exact":true}');
  IF NOT EXISTS(SELECT FROM public.ai_gateway_attempts WHERE id=stale AND status='timeout' AND NOT exact_usage AND standard_usd>0)
  THEN RAISE EXCEPTION 'unknown dispatched usage was lost or rewritten'; END IF;
  PERFORM public.ai_gateway_save('fixture',(SELECT settings||'{"pause":true}' FROM public.ai_gateway_config));
  IF public.ai_gateway_reserve(a,a::text,gen_random_uuid(),'study','study-basic','gemini-3.8-flash','primary',1000,200,false)->>'error'<>'paused'
  THEN RAISE EXCEPTION 'emergency pause failed in shadow mode'; END IF;
END $$;
