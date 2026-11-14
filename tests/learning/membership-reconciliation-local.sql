-- Disposable local PostgreSQL only. Roll back all test dates and records.
BEGIN;
DO $$
DECLARE
  early uuid := gen_random_uuid();
  mid uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  subject_id uuid;
  fixture_chapter uuid;
  purchase_id uuid;
  campaign_end timestamptz := now()+interval '8 days';
  quote jsonb;
  purchase jsonb;
  token text := repeat('f',64);
  next_token text := repeat('a',64);
  lease_id uuid;
  start_time timestamptz;
  order_no text := 'order_ReconcileFixture';
  pay_no text := 'pay_ReconcileFixture';
BEGIN
  IF has_function_privilege('authenticated','public.membership_claim_reconciliation(text)','EXECUTE') OR
     has_function_privilege('authenticated','public.membership_finish_reconciliation(uuid,uuid,text)','EXECUTE') OR
     has_table_privilege('authenticated','public.membership_purchases','UPDATE')
  THEN RAISE EXCEPTION 'privileged reconciliation or billing writes exposed'; END IF;

  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
    (early,'trial-early@example.test',now()),(mid,'trial-mid@example.test',now()),(other,'trial-free@example.test',now());
  UPDATE public.profiles SET status='approved' WHERE id IN (early,mid,other);
  UPDATE public.profiles SET created_at=now()-interval '7 days' WHERE id=early;
  IF lockdin_private.has_premium(early) THEN RAISE EXCEPTION 'free access started ahead of trial'; END IF;
  PERFORM public.membership_admin('fixture','campaign-save',null,jsonb_build_object(
    'title','Isolated launch window','description','Fixture','enabled',true,
    'starts_at',now()-interval '7 days','expires_at',campaign_end));
  IF NOT lockdin_private.has_premium(early) OR NOT lockdin_private.has_premium(mid) OR
      lockdin_private.membership_state(early)->'trial' IS DISTINCT FROM lockdin_private.membership_state(mid)->'trial'
  THEN RAISE EXCEPTION 'late registrant got a different plan or window'; END IF;
  IF EXISTS(SELECT FROM public.membership_purchases WHERE student_id IN (early,mid))
  THEN RAISE EXCEPTION 'trial created a payment record'; END IF;
  INSERT INTO public.subjects(name,code,slug,semester) VALUES('Fixture','PREM-LOCAL','premium-local-fixture',1) RETURNING id INTO subject_id;
  INSERT INTO public.units(subject_id,name,unit_number) VALUES(subject_id,'Fixture',1) RETURNING id INTO fixture_chapter;
  INSERT INTO public.student_chapter_progress VALUES(mid,fixture_chapter);

  PERFORM public.membership_admin('fixture','promotion-save',null,jsonb_build_object(
    'name','Festival fixture','headline','Festival','description','Fixture','mode','percent','value',20,
    'enabled',true,'banner',true,'plans',jsonb_build_array('monthly'),'starts_at',now()-interval '1 day',
    'expires_at',now()+interval '1 day','first_purchase',true,'priority',1,'stackable',false,'minimum',0));
  INSERT INTO public.membership_promotions(name,code,mode,value,enabled,starts_at,expires_at)
  VALUES('Expired fixture','EXPIRED','fixed',100,true,now()-interval '2 days',now()-interval '1 day');
  IF public.membership_checkout(early,'monthly','EXPIRED')->>'error' IS DISTINCT FROM 'coupon'
  THEN RAISE EXCEPTION 'expired coupon accepted'; END IF;
  quote := public.membership_checkout(early,'monthly',null);
  IF (quote->>'amount')::integer IS DISTINCT FROM 10320
     OR (public.membership_checkout(early,'six-month',null)->>'amount')::integer IS DISTINCT FROM 59400
     OR (public.membership_checkout(early,'yearly',null)->>'amount')::integer IS DISTINCT FROM 94800
  THEN RAISE EXCEPTION 'price or automatic scoped discount incorrect'; END IF;
  purchase := public.membership_checkout(early,'monthly',null,gen_random_uuid(),quote);
  purchase_id := (purchase->'purchase'->>'id')::uuid;
  IF NOT public.membership_bind_order(purchase_id,order_no,10320,'INR')
  THEN RAISE EXCEPTION 'provider order rejected'; END IF;
  UPDATE public.membership_purchases SET reserved_until=now()-interval '1 minute' WHERE id=purchase_id;

  IF EXISTS(SELECT FROM public.membership_claim_reconciliation(token))
  THEN RAISE EXCEPTION 'unminted token was accepted'; END IF;
  INSERT INTO lockdin_private.membership_reconcile_tokens VALUES(sha256(convert_to(token,'UTF8')),now()+interval '1 minute');
  SELECT lease INTO lease_id FROM public.membership_claim_reconciliation(token) WHERE id=purchase_id;
  IF lease_id IS NULL OR EXISTS(SELECT FROM lockdin_private.membership_reconcile_tokens WHERE digest=sha256(convert_to(token,'UTF8')))
  THEN RAISE EXCEPTION 'one-time claim did not acquire work and consume the token'; END IF;
  INSERT INTO lockdin_private.membership_reconcile_tokens VALUES(sha256(convert_to(next_token,'UTF8')),now()+interval '1 minute');
  IF EXISTS(SELECT FROM public.membership_claim_reconciliation(next_token) WHERE id=purchase_id)
  THEN RAISE EXCEPTION 'concurrent reconciliation could acquire the same checkout'; END IF;
  PERFORM public.membership_finish_reconciliation(purchase_id,gen_random_uuid(),'unpaid');
  IF (SELECT reconcile_lease FROM public.membership_purchases WHERE id=purchase_id) IS DISTINCT FROM lease_id
  THEN RAISE EXCEPTION 'stale completion overwrote lease'; END IF;
  PERFORM public.membership_record_payment(order_no,pay_no,10320,'INR',now(),0,0,null,null,'verification',null);
  PERFORM public.membership_record_payment(order_no,pay_no,10320,'INR',now(),0,0,null,'evtDelayed','payment.captured',now());
  PERFORM public.membership_finish_reconciliation(purchase_id,lease_id,'captured');
  IF (SELECT count(*) FROM lockdin_private.inbox_items(early) WHERE kind='billing' AND title='Premium purchase confirmed' AND href='/my-subscription')<>1
    OR EXISTS(SELECT FROM lockdin_private.inbox_items(mid) WHERE kind='billing')
  THEN RAISE EXCEPTION 'purchase notice was duplicated or shown to the wrong student'; END IF;
  PERFORM public.app_inbox_mark(early,'read',(SELECT key FROM lockdin_private.inbox_items(early) WHERE kind='billing'),null);
  IF EXISTS(SELECT FROM lockdin_private.inbox_items(early) WHERE kind='billing' AND read_at IS NULL)
  THEN RAISE EXCEPTION 'purchase notice could not be marked as read'; END IF;
  SELECT starts_at INTO start_time FROM public.membership_purchases WHERE id=purchase_id;
  IF start_time IS DISTINCT FROM campaign_end OR (SELECT count(*) FROM public.membership_purchases WHERE provider_payment=pay_no)<>1
  THEN RAISE EXCEPTION 'reconciliation or late webhook changed membership dates'; END IF;
  IF (public.membership_checkout(early,'monthly',null)->>'amount')::integer IS DISTINCT FROM 12900
  THEN RAISE EXCEPTION 'first-purchase discount was reused'; END IF;

  UPDATE public.membership_campaign SET starts_at=now()-interval '16 days', expires_at=now()-interval '1 day';
  IF lockdin_private.has_premium(mid) OR NOT EXISTS(SELECT FROM public.student_chapter_progress WHERE student_id=mid AND student_chapter_progress.chapter_id=fixture_chapter)
  THEN RAISE EXCEPTION 'expired trial still granted access or lost progress'; END IF;
  -- Model the clock moving past trial end and while a prepaid period is still active.
  UPDATE public.membership_purchases SET starts_at=now()-interval '1 day',expires_at=now()+interval '1 month' WHERE id=purchase_id;
  IF NOT lockdin_private.has_premium(early) THEN RAISE EXCEPTION 'paid access expired with trial'; END IF;
  UPDATE public.membership_purchases SET starts_at=now()-interval '32 days',expires_at=now()-interval '1 second' WHERE id=purchase_id;
  IF lockdin_private.has_premium(early) THEN RAISE EXCEPTION 'paid access did not expire'; END IF;
END
$$;
ROLLBACK;
