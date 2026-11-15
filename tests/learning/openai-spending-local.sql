DO $$
DECLARE student uuid:=gen_random_uuid(); trial_student uuid:=gen_random_uuid(); free_student uuid:=gen_random_uuid();
 req uuid:=gen_random_uuid(); attempt uuid; pending uuid; result jsonb; period record; old_begin timestamptz;
 paid uuid; anchor timestamp;
 fixture_time timestamptz:=now(); settings jsonb; expected numeric;
BEGIN
 IF has_function_privilege('authenticated','public.ai_openai_reserve(uuid,text,uuid,text,text,text,text,integer,integer)','execute')
   OR has_function_privilege('anon','public.ai_openai_finance()','execute') THEN
   RAISE EXCEPTION 'OpenAI controls exposed';
 END IF;
 INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
   (student,'openai-budget-a@example.test',now()),(trial_student,'openai-budget-b@example.test',now()),
   (free_student,'openai-budget-c@example.test',now());
 UPDATE public.profiles SET status='approved' WHERE id IN (student,trial_student,free_student);
 IF EXISTS(SELECT FROM lockdin_private.ai_openai_period(free_student,now())) THEN RAISE EXCEPTION 'Free granted paid AI'; END IF;
 INSERT INTO public.membership_grants(student_id,starts_at,expires_at,actor,reason)
 VALUES(student,fixture_time-interval '3 days',fixture_time+interval '6 days','fixture','budget'),
       (student,fixture_time-interval '1 day',fixture_time+interval '2 months','fixture','extension');
 SELECT * INTO period FROM lockdin_private.ai_openai_period(student,fixture_time);
 IF period.kind IS DISTINCT FROM 'grant' OR period.begins IS DISTINCT FROM fixture_time-interval '3 days'
   THEN RAISE EXCEPTION 'Overlapping grants reset the period'; END IF;
 UPDATE public.membership_campaign SET enabled=true,starts_at=fixture_time-interval '5 days',expires_at=fixture_time+interval '10 days';
 SELECT * INTO period FROM lockdin_private.ai_openai_period(trial_student,fixture_time);
 IF period.kind IS DISTINCT FROM 'trial' OR period.begins IS DISTINCT FROM fixture_time-interval '5 days'
   THEN RAISE EXCEPTION 'Campaign anchor differs by participant'; END IF;
 SELECT c.settings INTO settings FROM public.ai_gateway_config c WHERE singleton;
 settings:=settings||jsonb_build_object('fx',90,'fxAt','2026-11-15','paidControls',
    settings->'paidControls'||jsonb_build_object('premiumOrdinary',1,'lunaRpm',10,'trialInr',0.05,'terraRpm',10));
 PERFORM public.ai_gateway_save('fixture',settings);
 result:=public.ai_openai_reserve(student,student::text,req,'study','study-basic','gpt-6-luna','primary',1000,200);
 attempt:=(result->>'attempt')::uuid;
 IF attempt IS NULL THEN RAISE EXCEPTION 'Expected reservation: %',result; END IF;
 IF public.ai_openai_reserve(student,student::text,gen_random_uuid(),'quiz','quiz','gpt-6-luna','primary',1000,200)->>'error'
     IS DISTINCT FROM 'budget' THEN RAISE EXCEPTION 'Provisional operation failed to reserve aggregate allowance'; END IF;
 IF public.ai_openai_reserve(student,student::text,req,'study','study-basic','gpt-6-luna','primary',1000,200)->>'error'
     IS DISTINCT FROM 'duplicate' THEN RAISE EXCEPTION 'Duplicate reservation accepted'; END IF;
 IF NOT public.ai_openai_dispatch(attempt) OR public.ai_openai_dispatch(attempt) THEN RAISE EXCEPTION 'Dispatch was not idempotent'; END IF;
 PERFORM public.ai_openai_finish(attempt,'success',200,5,'{"input":500,"cached":100,"visible":100,"thinking":10,"total":610,"exact":true}');
 PERFORM public.ai_openai_finish(attempt,'failed',503,0,'{}');
 expected:=(400*.10+100*.01+110*.50)*90/1000000;
 IF NOT EXISTS(SELECT FROM public.ai_gateway_attempts WHERE id=attempt AND exact_usage AND standard_inr=expected)
   THEN RAISE EXCEPTION 'Cached and reasoning usage did not settle correctly'; END IF;
 PERFORM public.ai_gateway_complete(student::text,'study',req);
 IF (public.ai_openai_student_usage(student)->'usage'->>'study')::integer IS DISTINCT FROM 1
   OR (public.ai_openai_student_usage(trial_student)->'usage'->>'study')::integer IS DISTINCT FROM 0
   THEN RAISE EXCEPTION 'Student usage attribution failed'; END IF;
 IF public.ai_openai_reserve(trial_student,trial_student::text,gen_random_uuid(),'rescue','rescue-grading','gpt-6.1-terra','primary',1000,200)->>'error'
     IS DISTINCT FROM 'budget' THEN RAISE EXCEPTION 'Trial spending cap not enforced'; END IF;
 result:=public.ai_openai_reserve(student,student::text,gen_random_uuid(),'rescue','rescue-grading','gpt-6.1-terra','primary',1000,200);
 pending:=(result->>'attempt')::uuid;
 IF pending IS NULL THEN RAISE EXCEPTION 'Separate grading operation cap unavailable: %',result; END IF;
 PERFORM public.ai_gateway_save('fixture',settings||'{"pause":true}'::jsonb);
 IF public.ai_openai_dispatch(pending) THEN RAISE EXCEPTION 'Emergency pause failed at dispatch'; END IF;
 PERFORM public.ai_gateway_finish(pending,'cancelled_before_dispatch',NULL,0,'{}');
 IF NOT EXISTS(SELECT FROM public.ai_gateway_attempts WHERE id=pending AND standard_inr=0)
   THEN RAISE EXCEPTION 'Pre-dispatch cancellation retained estimated spend'; END IF;
 SELECT allowance_start INTO old_begin FROM public.ai_gateway_operations WHERE request_id=req;
 IF old_begin IS NULL THEN RAISE EXCEPTION 'Missing service window'; END IF;
 anchor:=date_trunc('month',fixture_time AT TIME ZONE 'Asia/Kolkata')-interval '1 day';
 INSERT INTO public.membership_purchases(student_id,request_id,snapshot,listed,amount,state,reserved_until,captured_at,starts_at,expires_at,fee)
 VALUES(free_student,gen_random_uuid(),'{"months":6,"planId":"six_months"}',59400,55000,'captured',fixture_time,fixture_time,
   anchor AT TIME ZONE 'Asia/Kolkata',(anchor+interval '6 months') AT TIME ZONE 'Asia/Kolkata',1000)
 RETURNING id INTO paid;
 INSERT INTO public.membership_purchases(student_id,request_id,snapshot,listed,amount,state,reserved_until,captured_at,starts_at,expires_at)
 VALUES(free_student,gen_random_uuid(),'{"months":1,"planId":"monthly"}',12900,12900,'captured',fixture_time,fixture_time,
   (anchor+interval '6 months') AT TIME ZONE 'Asia/Kolkata',(anchor+interval '7 months') AT TIME ZONE 'Asia/Kolkata');
 SELECT * INTO period FROM lockdin_private.ai_openai_period(free_student,(anchor+interval '2 months') AT TIME ZONE 'Asia/Kolkata');
 IF period.purchase IS DISTINCT FROM paid OR period.begins IS DISTINCT FROM (anchor+interval '2 months') AT TIME ZONE 'Asia/Kolkata'
   OR period.ends IS DISTINCT FROM (anchor+interval '3 months') AT TIME ZONE 'Asia/Kolkata'
 THEN RAISE EXCEPTION 'Month-end anchor or queued renewal changed the paid window'; END IF;
 PERFORM public.ai_openai_finance();
END $$;
