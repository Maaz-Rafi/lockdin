
-- Run only against a disposable local database after the Premium migration.
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  request_a uuid := gen_random_uuid();
  request_b uuid := gen_random_uuid();
  offer uuid;
  first_id uuid;
  second_id uuid;
  quote jsonb;
  purchase jsonb;
  goal timestamptz := '2027-01-31 23:55:00+05:30';
  end_of_trial timestamptz := now()+interval '14 days';
  count_before integer;
BEGIN
  IF has_table_privilege('anon','public.membership_purchases','SELECT') OR
    has_table_privilege('authenticated','public.membership_purchases','SELECT') OR
    has_function_privilege('authenticated','public.membership_for_student(uuid)','EXECUTE') OR
    has_function_privilege('anon','public.membership_bind_order(uuid,text,integer,text)','EXECUTE')
  THEN RAISE EXCEPTION 'billing privileges leaked'; END IF;

  INSERT INTO auth.users(id,email,email_confirmed_at)
  VALUES(a,'membership-a@example.test',now()),(b,'membership-b@example.test',now()),(c,'membership-c@example.test',now());
  UPDATE public.profiles SET status='approved' WHERE id IN (a,b);
  UPDATE public.profiles SET status='suspended' WHERE id=c;
  IF lockdin_private.has_premium(a) THEN RAISE EXCEPTION 'unexpected free user access'; END IF;
  INSERT INTO public.subscription_entitlements(student_id,starts_at,expires_at,note,granted_by)
  VALUES(b,now()-interval '1 day',now()+interval '1 day','Legacy fixture','fixture');
  IF NOT lockdin_private.has_premium(b) THEN RAISE EXCEPTION 'legacy grant changed'; END IF;
  PERFORM public.membership_admin('fixture','campaign-save',null,jsonb_build_object(
    'title','Test trial','description','Synthetic only','enabled',true,
    'starts_at',now()-interval '1 day','expires_at',end_of_trial));
  IF NOT lockdin_private.has_premium(a) OR lockdin_private.has_premium(c) THEN RAISE EXCEPTION 'trial approval boundary failed'; END IF;
  PERFORM public.membership_for_student(a);
  PERFORM public.membership_for_student(a);
  IF (SELECT count(*) FROM public.membership_campaign_visits WHERE student_id=a)<>1 THEN RAISE EXCEPTION 'trial reach duplicate'; END IF;

  INSERT INTO public.membership_promotions(name,code,mode,value,enabled,starts_at,expires_at,max_total,first_purchase)
  VALUES('Test coupon','FIXTURE','percent',30,true,now()-interval '1 day',now()+interval '1 day',1,true)
  RETURNING id INTO offer;
  quote := public.membership_checkout(a,'monthly','FIXTURE');
  IF (quote->>'amount')::integer<>9030 THEN RAISE EXCEPTION 'incorrect coupon quote'; END IF;
  IF public.membership_checkout(a,'monthly','FIXTURE',request_a,quote||'{"amount":101}') ->> 'error' <> 'changed'
  THEN RAISE EXCEPTION 'client quote could override amount'; END IF;
  purchase := public.membership_checkout(a,'monthly','FIXTURE',request_a,quote);
  first_id := (purchase->'purchase'->>'id')::uuid;
  IF first_id IS NULL OR (purchase->'purchase'->>'campaign_end')::timestamptz<>end_of_trial THEN
    RAISE EXCEPTION 'campaign floor not locked'; END IF;
  IF (public.membership_checkout(a,'monthly','FIXTURE',request_a,quote)->'purchase'->>'id')::uuid<>first_id
  THEN RAISE EXCEPTION 'retry should return the same purchase'; END IF;
  IF public.membership_checkout(b,'monthly','FIXTURE')->>'error'<>'coupon' THEN RAISE EXCEPTION 'held coupon was reusable'; END IF;

  UPDATE public.membership_purchases SET reserved_until=now()-interval '1 second' WHERE id=first_id;
  IF NOT public.membership_expire(first_id) OR public.membership_checkout(b,'monthly','FIXTURE')->>'error' IS NOT NULL
  THEN RAISE EXCEPTION 'invalid expiration or reservation release'; END IF;
  IF NOT public.membership_bind_order(first_id,'order_LateFixture',9030,'INR') THEN RAISE EXCEPTION 'late provider order not matched'; END IF;
  IF public.membership_record_payment('order_LateFixture','pay_LateFixture',9030,'INR',now(),0,0,null,'evtLate','test',now())<>'refund_review'
    OR EXISTS(SELECT FROM public.membership_purchases WHERE id=first_id AND starts_at IS NOT NULL)
  THEN RAISE EXCEPTION 'late capture granted access'; END IF;

  PERFORM public.membership_admin('fixture','campaign-end',null,'{}');
  IF lockdin_private.has_premium(a) OR NOT lockdin_private.has_premium(b) THEN RAISE EXCEPTION 'campaign end damaged access'; END IF;
  quote:=public.membership_checkout(a,'monthly',null);
  purchase:=public.membership_checkout(a,'monthly',null,gen_random_uuid(),quote);
  first_id:=(purchase->'purchase'->>'id')::uuid;
  IF NOT public.membership_bind_order(first_id,'order_MonthEnd',12900,'INR') THEN RAISE EXCEPTION 'provider order not matched'; END IF;
  IF public.membership_record_payment('order_MonthEnd','pay_MonthEnd',100,'INR',goal,0,0,null,'evtInvalid','test',goal)<>'invalid_payment'
  THEN RAISE EXCEPTION 'incorrect amount accepted'; END IF;
  IF public.membership_record_payment('order_MonthEnd','pay_MonthEnd',12900,'INR',goal,0,10,null,'evtCapture','test',goal)<>'captured'
  THEN RAISE EXCEPTION 'valid capture rejected'; END IF;
  PERFORM public.membership_record_payment('order_MonthEnd','pay_MonthEnd',12900,'INR',goal,0,10,null,'evtCapture','test',goal);
  IF (SELECT expires_at FROM public.membership_purchases WHERE id=first_id)<>'2027-02-28 23:55:00+05:30'::timestamptz
  THEN RAISE EXCEPTION 'month-end renewal or duplicate settlement failed'; END IF;
  IF (SELECT count(*) FROM public.membership_events WHERE id='evtCapture')<>1 THEN RAISE EXCEPTION 'duplicate event'; END IF;

  SELECT count(*) INTO count_before FROM public.membership_purchases;
  PERFORM public.membership_admin('fixture','plan-draft','monthly',
    '{"name":"Revised","amount":13900,"months":1,"enabled":true,"featured":false,"position":1}');
  PERFORM public.membership_admin('fixture','plan-publish','monthly','{}');
  quote := public.membership_checkout(a,'monthly',null);
  IF (quote->>'amount')::integer<>13900 OR (SELECT amount FROM public.membership_purchases WHERE id=first_id)<>12900
  THEN RAISE EXCEPTION 'immutable plan terms failed'; END IF;
  purchase := public.membership_checkout(a,'monthly',null,request_b,quote);
  second_id := (purchase->'purchase'->>'id')::uuid;
  IF NOT public.membership_bind_order(second_id,'order_Extend',13900,'INR') THEN RAISE EXCEPTION 'second order not matched'; END IF;
  PERFORM public.membership_record_payment('order_Extend','pay_Extend',13900,'INR',goal,0,10,null,'evtExtend','test',goal);
  IF (SELECT starts_at FROM public.membership_purchases WHERE id=second_id)<>
    (SELECT expires_at FROM public.membership_purchases WHERE id=first_id)
    OR (SELECT count(*) FROM public.membership_purchases)<>count_before+1
  THEN RAISE EXCEPTION 'renewal extension failed'; END IF;
  PERFORM public.membership_record_payment('order_MonthEnd','pay_MonthEnd',12900,'INR',goal,12900,10,null,'evtRefund','test',goal);
  PERFORM public.membership_record_payment('order_MonthEnd','pay_MonthEnd',12900,'INR',goal,0,10,null,'evtOutOfOrder','test',goal);
  IF (SELECT state FROM public.membership_purchases WHERE id=first_id)<>'refunded' OR
    (SELECT state FROM public.membership_purchases WHERE id=second_id)<>'captured'
  THEN RAISE EXCEPTION 'reversal or event ordering failed'; END IF;

  IF NOT public.membership_ai_reserve(a,20,1,100,2,100) OR public.membership_ai_reserve(a,20,1,100,2,100)
    OR NOT public.membership_ai_reserve(b,20,1,100,2,100) OR public.membership_ai_reserve(c,20,1,100,2,100)
  THEN RAISE EXCEPTION 'AI budget boundary failed'; END IF;
  IF (public.membership_report(null,null)->>'trialReached')::integer<>1 THEN RAISE EXCEPTION 'analytics missing trial reach'; END IF;
END
$$;
ROLLBACK;
