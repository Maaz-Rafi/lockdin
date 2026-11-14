
CREATE TABLE public.membership_plans (
  id text PRIMARY KEY,
  published jsonb,
  draft jsonb,
  revision integer NOT NULL DEFAULT 1
);

CREATE TABLE public.membership_campaign (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  title text NOT NULL DEFAULT 'Founding Batch Access',
  description text NOT NULL DEFAULT 'Premium is free during the launch window.',
  starts_at timestamptz,
  expires_at timestamptz,
  CHECK (NOT enabled OR (starts_at IS NOT NULL AND expires_at > starts_at))
);
INSERT INTO public.membership_campaign DEFAULT VALUES;

CREATE TABLE public.membership_campaign_visits (
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  campaign_start timestamptz NOT NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, campaign_start)
);

CREATE TABLE public.membership_promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  headline text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  code text UNIQUE CHECK (code ~ '^[A-Z0-9-]{3,32}$'),
  mode text NOT NULL CHECK (mode IN ('percent','fixed')),
  value integer NOT NULL CHECK (value > 0),
  enabled boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  banner boolean NOT NULL DEFAULT false,
  plans text[] NOT NULL DEFAULT '{}',
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  max_total integer CHECK (max_total > 0),
  max_student integer CHECK (max_student > 0),
  minimum integer NOT NULL DEFAULT 0 CHECK (minimum >= 0),
  first_purchase boolean NOT NULL DEFAULT false,
  priority integer NOT NULL DEFAULT 0,
  stackable boolean NOT NULL DEFAULT false,
  eligible uuid[],
  CHECK (expires_at > starts_at),
  CHECK (mode <> 'percent' OR value <= 100)
);

CREATE TABLE public.membership_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id),
  request_id uuid NOT NULL,
  snapshot jsonb NOT NULL,
  listed integer NOT NULL,
  amount integer NOT NULL CHECK (amount >= 100 AND amount <= listed),
  campaign_end timestamptz,
  state text NOT NULL DEFAULT 'creating' CHECK (state IN (
    'creating','pending','expired','captured','refund_review','refunded','disputed','charged_back'
  )),
  reserved_until timestamptz NOT NULL,
  provider_order text UNIQUE,
  provider_payment text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  captured_at timestamptz,
  verified_at timestamptz,
  starts_at timestamptz,
  expires_at timestamptz,
  refunded_amount integer NOT NULL DEFAULT 0 CHECK (refunded_amount BETWEEN 0 AND amount),
  fee integer CHECK (fee >= 0),
  dispute_checked_at timestamptz,
  UNIQUE (student_id, request_id)
);
CREATE INDEX membership_student_state ON public.membership_purchases(student_id,state,expires_at);
CREATE INDEX membership_pending_deadline ON public.membership_purchases(reserved_until)
  WHERE state IN ('creating','pending');

CREATE TABLE public.membership_redemptions (
  purchase_id uuid NOT NULL REFERENCES public.membership_purchases(id),
  promotion_id uuid NOT NULL REFERENCES public.membership_promotions(id),
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','used','released')),
  PRIMARY KEY (purchase_id,promotion_id)
);
CREATE INDEX membership_redemption_limits ON public.membership_redemptions(promotion_id,state);

CREATE TABLE public.membership_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id),
  reason text NOT NULL,
  actor text NOT NULL,
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > starts_at)
);
CREATE INDEX membership_grants_student ON public.membership_grants(student_id,expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE public.membership_events (
  id text PRIMARY KEY,
  kind text NOT NULL,
  purchase_id uuid REFERENCES public.membership_purchases(id),
  processed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.membership_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL,
  action text NOT NULL,
  record_id text,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['membership_plans','membership_campaign','membership_campaign_visits',
    'membership_promotions','membership_purchases','membership_redemptions','membership_grants',
    'membership_events','membership_audit'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', relation);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', relation);
  END LOOP;
END
$$;
GRANT USAGE ON SEQUENCE public.membership_audit_id_seq TO service_role;

INSERT INTO public.membership_plans(id,published)
VALUES
('monthly','{"name":"Monthly","months":1,"amount":12900,"description":"One month of Premium","enabled":true,"featured":false,"position":1}'),
('six-month','{"name":"Six Months","months":6,"amount":59400,"description":"Six months of Premium","enabled":true,"featured":true,"position":2}'),
('yearly','{"name":"Yearly","months":12,"amount":94800,"description":"Twelve months of Premium","enabled":true,"featured":false,"position":3}');

CREATE FUNCTION lockdin_private.membership_state(p_student uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  WITH status AS (
    SELECT status FROM public.profiles WHERE id=p_student
  ), purchase AS (
    SELECT max(expires_at) FILTER (WHERE starts_at<=now() AND expires_at>now()) AS paid_until,
           min(starts_at) FILTER (WHERE starts_at>now()) AS scheduled,
           max(expires_at) FILTER (WHERE expires_at<=now()) AS expired
    FROM public.membership_purchases WHERE student_id=p_student AND state IN ('captured','disputed')
  ), grants AS (
    SELECT max(expires_at) AS grant_until FROM (
      SELECT starts_at,expires_at,revoked_at FROM public.membership_grants WHERE student_id=p_student
      UNION ALL
      SELECT starts_at,expires_at,revoked_at FROM public.subscription_entitlements WHERE student_id=p_student
    ) g WHERE revoked_at IS NULL AND starts_at<=now() AND expires_at>now()
  ), trial AS (
    SELECT title,description,starts_at,expires_at,
      enabled AND now()>=starts_at AND now()<expires_at AS active
    FROM public.membership_campaign
  )
  SELECT jsonb_build_object(
    'approved',coalesce((SELECT status='approved' FROM status),false),
    'premium',coalesce((SELECT status='approved' FROM status),false)
      AND (paid_until IS NOT NULL OR grant_until IS NOT NULL OR coalesce(active,false)),
    'paidUntil',paid_until,'scheduledAt',scheduled,'expiredAt',expired,'grantUntil',grant_until,
    'trial',CASE WHEN active AND (SELECT status='approved' FROM status) THEN
      jsonb_build_object('title',title,'description',description,'startsAt',starts_at,'expiresAt',expires_at) END,
    'legacy', (SELECT to_jsonb(e) FROM public.subscription_entitlements e WHERE student_id=p_student),
    'pending', EXISTS(SELECT FROM public.membership_purchases WHERE student_id=p_student AND state IN ('creating','pending'))
  ) FROM purchase CROSS JOIN grants CROSS JOIN trial
$$;
CREATE FUNCTION lockdin_private.has_premium(p_student uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT (lockdin_private.membership_state(p_student)->>'premium')::boolean
$$;
CREATE FUNCTION public.membership_for_student(p_student uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE membership jsonb;
BEGIN
  membership := lockdin_private.membership_state(p_student);
  IF jsonb_typeof(membership->'trial')='object' THEN
    INSERT INTO public.membership_campaign_visits(student_id,campaign_start)
    SELECT p_student,(membership->'trial'->>'startsAt')::timestamptz
    WHERE NOT EXISTS (
      SELECT FROM public.membership_campaign_visits WHERE student_id=p_student
        AND campaign_start=(membership->'trial'->>'startsAt')::timestamptz
    ) ON CONFLICT DO NOTHING;
  END IF;
  RETURN membership;
END
$$;
GRANT USAGE ON SCHEMA lockdin_private TO service_role;
REVOKE ALL ON FUNCTION lockdin_private.membership_state(uuid),lockdin_private.has_premium(uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.membership_state(uuid),lockdin_private.has_premium(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.membership_for_student(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_for_student(uuid) TO service_role;


CREATE FUNCTION public.membership_checkout(p_student uuid,p_plan text,p_code text,p_request uuid DEFAULT NULL,p_expected jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  plan public.membership_plans%ROWTYPE;
  purchase public.membership_purchases%ROWTYPE;
  offer public.membership_promotions%ROWTYPE;
  selected uuid[] := '{}';
  discounts jsonb := '[]';
  total integer;
  listed integer;
  reduction integer;
  campaign_end timestamptz;
  phase integer;
BEGIN
  IF NOT EXISTS (SELECT FROM public.profiles WHERE id=p_student AND status='approved') THEN
    RETURN jsonb_build_object('error','approval');
  END IF;
  IF p_request IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('membership-checkout',0));
    SELECT * INTO purchase FROM public.membership_purchases WHERE student_id=p_student AND request_id=p_request;
    IF FOUND THEN
      IF purchase.snapshot->>'planId'<>p_plan THEN RETURN jsonb_build_object('error','request'); END IF;
      RETURN jsonb_build_object('purchase',to_jsonb(purchase),'fresh',false);
    END IF;
    IF EXISTS (SELECT FROM public.membership_purchases WHERE student_id=p_student AND state IN ('creating','pending')) THEN
      RETURN jsonb_build_object('error','pending');
    END IF;
  END IF;
  SELECT * INTO plan FROM public.membership_plans WHERE id=p_plan;
  IF NOT FOUND OR NOT coalesce((plan.published->>'enabled')::boolean,false) THEN
    RETURN jsonb_build_object('error','plan');
  END IF;
  listed := (plan.published->>'amount')::integer;
  total := listed;
  SELECT c.expires_at INTO campaign_end FROM public.membership_campaign c WHERE
    c.enabled AND now()>=c.starts_at AND now()<c.expires_at;

  FOR phase IN 1..2 LOOP
    IF phase=2 AND p_code IS NULL THEN EXIT; END IF;
    SELECT m.* INTO offer FROM public.membership_promotions m
    WHERE m.enabled AND NOT m.archived AND now()>=m.starts_at AND now()<m.expires_at
      AND ((phase=1 AND m.code IS NULL) OR (phase=2 AND m.code=p_code))
      AND (cardinality(m.plans)=0 OR p_plan=ANY(m.plans))
      AND (m.eligible IS NULL OR p_student=ANY(m.eligible))
      AND listed>=m.minimum
      AND (NOT m.first_purchase OR NOT EXISTS (
        SELECT FROM public.membership_purchases old
        WHERE old.student_id=p_student AND old.captured_at IS NOT NULL))
      AND (m.max_total IS NULL OR m.max_total > (
        SELECT count(*) FROM public.membership_redemptions r WHERE r.promotion_id=m.id AND r.state<>'released'))
      AND (m.max_student IS NULL OR m.max_student > (
        SELECT count(*) FROM public.membership_redemptions r JOIN public.membership_purchases b ON b.id=r.purchase_id
        WHERE r.promotion_id=m.id AND r.state<>'released' AND b.student_id=p_student))
      AND listed-(CASE m.mode WHEN 'fixed' THEN m.value ELSE (listed::bigint*m.value/100)::integer END)>=100
    ORDER BY CASE m.mode WHEN 'fixed' THEN m.value ELSE (listed::bigint*m.value/100)::integer END DESC,
      m.priority DESC,m.id
    LIMIT 1;
    IF NOT FOUND THEN
      IF phase=2 THEN RETURN jsonb_build_object('error','coupon'); END IF;
      CONTINUE;
    END IF;
    IF phase=2 AND cardinality(selected)>0 AND (NOT offer.stackable OR NOT EXISTS (
      SELECT FROM public.membership_promotions WHERE id=selected[1] AND stackable
    )) THEN
      total := listed;
      selected := '{}';
      discounts := '[]';
    END IF;
    reduction := CASE offer.mode WHEN 'fixed' THEN offer.value ELSE (total::bigint*offer.value/100)::integer END;
    IF total-reduction<100 OR reduction<1 THEN RETURN jsonb_build_object('error','coupon'); END IF;
    total := total-reduction;
    selected := array_append(selected,offer.id);
    discounts := discounts || jsonb_build_array(jsonb_build_object(
      'name',coalesce(nullif(offer.headline,''),offer.name),'amount',reduction,'banner',offer.banner));
  END LOOP;

  IF p_request IS NULL OR p_expected IS DISTINCT FROM jsonb_build_object(
    'listed',listed,'amount',total,'discounts',discounts,'revision',plan.revision,'campaignEnd',campaign_end
  ) THEN
    RETURN CASE WHEN p_request IS NOT NULL THEN jsonb_build_object('error','changed') ELSE
      jsonb_build_object('listed',listed,'amount',total,'discounts',discounts,
        'revision',plan.revision,'campaignEnd',campaign_end) END;
  END IF;
  INSERT INTO public.membership_purchases(student_id,request_id,snapshot,listed,amount,campaign_end,reserved_until)
  VALUES(p_student,p_request,plan.published||jsonb_build_object(
    'planId',p_plan,'revision',plan.revision,'discounts',discounts),listed,total,campaign_end,now()+interval '15 minutes')
  RETURNING * INTO purchase;
  INSERT INTO public.membership_redemptions(purchase_id,promotion_id) SELECT purchase.id,unnest(selected);
  RETURN jsonb_build_object('purchase',to_jsonb(purchase),'fresh',true);
END
$$;

CREATE FUNCTION public.membership_expire(p_purchase uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('membership-checkout',0));
  UPDATE public.membership_purchases SET state='expired'
  WHERE id=p_purchase AND state IN ('creating','pending') AND reserved_until<=now();
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.membership_redemptions SET state='released' WHERE purchase_id=p_purchase AND state='reserved';
  RETURN true;
END
$$;

CREATE FUNCTION public.membership_record_payment(
  p_order text,p_payment text,p_amount integer,p_currency text,p_captured_at timestamptz,
  p_refunded integer,p_fee integer,p_dispute text,p_event text,p_kind text,p_event_at timestamptz
) RETURNS text LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  purchase public.membership_purchases%ROWTYPE;
  starts timestamptz;
  ends timestamptz;
  next_state text;
  refunded integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('membership-checkout',0));
  SELECT * INTO purchase FROM public.membership_purchases WHERE provider_order=p_order FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown_order'; END IF;
  IF p_captured_at IS NULL OR coalesce(p_refunded,0) NOT BETWEEN 0 AND purchase.amount
    OR p_currency IS DISTINCT FROM 'INR' OR p_amount IS DISTINCT FROM purchase.amount
    OR (purchase.provider_payment IS NOT NULL AND purchase.provider_payment<>p_payment)
    OR p_payment IS NULL THEN RETURN 'invalid_payment'; END IF;
  IF p_event IS NOT NULL THEN
    INSERT INTO public.membership_events(id,kind,purchase_id) VALUES(p_event,p_kind,purchase.id)
    ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN purchase.state; END IF;
  END IF;
  IF p_dispute IS NOT NULL AND (p_event_at IS NULL OR purchase.dispute_checked_at>p_event_at OR
    (purchase.dispute_checked_at=p_event_at AND p_dispute='open' AND purchase.state<>'disputed')) THEN
    p_dispute := NULL;
  END IF;
  refunded := greatest(purchase.refunded_amount,coalesce(p_refunded,0));
  IF refunded=purchase.amount THEN next_state := 'refunded';
  ELSIF p_dispute='lost' OR purchase.state='charged_back' THEN next_state := 'charged_back';
  ELSIF purchase.state='refund_review' OR (purchase.state='expired' AND purchase.amount<purchase.listed)
    THEN next_state := 'refund_review';
  ELSIF p_dispute='open' OR (purchase.state='disputed' AND p_dispute IS NULL)
    THEN next_state := 'disputed';
  ELSE next_state := 'captured';
  END IF;
  IF purchase.starts_at IS NULL AND next_state IN ('captured','disputed') THEN
    SELECT greatest(p_captured_at,purchase.campaign_end,max(b.expires_at)) INTO starts
      FROM public.membership_purchases b
      WHERE b.student_id=purchase.student_id AND b.state IN ('captured','disputed') AND b.id<>purchase.id;
    ends := ((starts AT TIME ZONE 'Asia/Kolkata') + make_interval(months => (purchase.snapshot->>'months')::integer))
      AT TIME ZONE 'Asia/Kolkata';
  END IF;
  UPDATE public.membership_purchases SET
    provider_payment=p_payment,captured_at=coalesce(captured_at,p_captured_at),verified_at=coalesce(verified_at,now()),
    starts_at=coalesce(starts_at,starts),expires_at=coalesce(expires_at,ends),
    state=next_state,refunded_amount=refunded,fee=coalesce(p_fee,fee),
    dispute_checked_at=CASE WHEN p_dispute IS NOT NULL THEN p_event_at ELSE dispute_checked_at END
  WHERE id=purchase.id;
  IF starts IS NOT NULL THEN
    UPDATE public.membership_redemptions SET state='used' WHERE purchase_id=purchase.id AND state='reserved';
  ELSIF next_state IN ('refunded','charged_back') THEN
    UPDATE public.membership_redemptions SET state='released' WHERE purchase_id=purchase.id AND state='reserved';
  END IF;
  RETURN next_state;
END
$$;
REVOKE ALL ON FUNCTION public.membership_checkout(uuid,text,text,uuid,jsonb),
  public.membership_expire(uuid),public.membership_record_payment(text,text,integer,text,timestamptz,integer,integer,text,text,text,timestamptz)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_checkout(uuid,text,text,uuid,jsonb),
  public.membership_expire(uuid),public.membership_record_payment(text,text,integer,text,timestamptz,integer,integer,text,text,text,timestamptz)
  TO service_role;


-- Preserve the existing feature-specific checks and share the new entitlement calculation.
CREATE OR REPLACE FUNCTION public.claim_quiz_arena(p_student uuid,p_request uuid,p_selection jsonb)
RETURNS TABLE(state text,result jsonb,lease_token uuid,free boolean) LANGUAGE plpgsql
SET search_path = '' AS $$
DECLARE saved public.quiz_arena_requests;
DECLARE paid boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_student::text, 112805));
  paid := lockdin_private.has_premium(p_student);
  SELECT * INTO saved FROM public.quiz_arena_requests r WHERE r.student_id=p_student AND r.request_id=p_request;
  IF FOUND THEN
    IF saved.selection IS DISTINCT FROM p_selection THEN RETURN QUERY SELECT 'conflict',NULL::jsonb,NULL::uuid,saved.free; RETURN; END IF;
    IF NOT saved.free AND NOT paid THEN RETURN QUERY SELECT 'subscription',NULL::jsonb,NULL::uuid,false; RETURN; END IF;
    IF saved.result IS NOT NULL THEN RETURN QUERY SELECT 'ready',saved.result,NULL::uuid,saved.free; RETURN; END IF;
    IF saved.lease_until>now() THEN RETURN QUERY SELECT 'busy',NULL::jsonb,NULL::uuid,saved.free; RETURN; END IF;
    DELETE FROM public.quiz_arena_requests r WHERE r.student_id=p_student AND r.request_id=p_request;
  END IF;
  DELETE FROM public.quiz_arena_requests r WHERE r.student_id=p_student AND r.result IS NULL AND r.lease_until<=now();
  IF NOT paid THEN
    SELECT * INTO saved FROM public.quiz_arena_requests r WHERE r.student_id=p_student AND r.free;
    IF FOUND THEN
      RETURN QUERY SELECT CASE WHEN saved.result IS NULL THEN 'busy' ELSE 'subscription' END,NULL::jsonb,NULL::uuid,true;
      RETURN;
    END IF;
  END IF;
  INSERT INTO public.quiz_arena_requests(student_id,request_id,selection,free,lease_until)
    VALUES(p_student,p_request,p_selection,NOT paid,now()+interval '3 minutes')
    RETURNING * INTO saved;
  RETURN QUERY SELECT 'claimed',NULL::jsonb,saved.lease_token,saved.free;
END $$;
CREATE OR REPLACE FUNCTION public.score_quiz_arena(p_student uuid,p_request uuid,p_index integer,p_option integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE saved public.quiz_arena_requests;
DECLARE questions jsonb;
DECLARE total integer;
DECLARE score integer;
BEGIN
  SELECT * INTO saved FROM public.quiz_arena_requests
    WHERE student_id=p_student AND request_id=p_request FOR UPDATE;
  IF NOT FOUND OR saved.result IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Quiz not found.'; END IF;
  IF NOT saved.free AND NOT lockdin_private.has_premium(p_student) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='An active subscription is required.';
  END IF;
  questions := saved.result->'questions';
  total := jsonb_array_length(questions);
  IF p_index IS NOT NULL THEN
    IF p_index<0 OR p_index>=total OR p_option IS NULL OR p_option<0 OR p_option>=jsonb_array_length(questions->p_index->'options') THEN
      RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Choose a valid question and answer.';
    END IF;
    IF NOT (saved.submitted_answers ? p_index::text) AND saved.completed_at IS NULL THEN
      UPDATE public.quiz_arena_requests SET submitted_answers = submitted_answers || jsonb_build_object(p_index::text,p_option)
        WHERE student_id=p_student AND request_id=p_request RETURNING * INTO saved;
    END IF;
    RETURN jsonb_build_object('choice',saved.submitted_answers->p_index::text);
  END IF;
  IF saved.completed_at IS NOT NULL THEN
    RETURN jsonb_build_object('score',saved.completed_score,'total',total,'xp',saved.completed_score*10);
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(saved.submitted_answers)) <> total THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Answer every question before finishing.';
  END IF;
  SELECT count(*) INTO score FROM jsonb_array_elements(questions) WITH ORDINALITY q(question,position)
  WHERE (question->>'correctIndex')::integer=(saved.submitted_answers->>((position-1)::text))::integer;
  UPDATE public.quiz_arena_requests SET completed_at=now(),completed_score=score
    WHERE student_id=p_student AND request_id=p_request;
  IF score>0 THEN
    INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
      VALUES ('quiz',p_request,p_student,score*10);
  END IF;
  RETURN jsonb_build_object('score',score,'total',total,'xp',score*10);
END $$;
CREATE OR REPLACE FUNCTION lockdin_private.hub_eligible(p_student uuid,p_access text DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
   SELECT 1 FROM public.profiles p CROSS JOIN public.hub_settings s
   LEFT JOIN public.hub_restrictions r ON r.student_id=p.id
   WHERE p.id=p_student AND p.status='approved' AND (p.role=ANY(s.eligible_roles)
     OR ('moderator'=ANY(s.eligible_roles) AND EXISTS(SELECT 1 FROM public.hub_moderators hm WHERE hm.student_id=p.id)))
   AND s.enabled AND NOT coalesce(r.blocked,false)
   AND EXISTS(SELECT 1 FROM auth.users u JOIN auth.identities i ON i.user_id=u.id
     WHERE u.id=p.id AND u.email_confirmed_at IS NOT NULL AND i.provider='google'
       AND i.identity_data->'email_verified'='true'::jsonb AND lower(i.identity_data->>'email')=lower(u.email))
   AND ((s.access='students' AND coalesce(p_access,'students')='students') OR lockdin_private.has_premium(p_student))
 )
$$;
CREATE OR REPLACE FUNCTION public.dispatch_announcements(p_id uuid DEFAULT null)
RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE a public.app_announcements;
DECLARE delivered integer:=0;
BEGIN
 FOR a IN SELECT * FROM public.app_announcements WHERE status='scheduled' AND publish_at<=clock_timestamp()
  AND (retry_at IS NULL OR retry_at<=clock_timestamp()) AND (p_id IS NULL OR id=p_id)
  ORDER BY publish_at LIMIT 10 FOR UPDATE SKIP LOCKED LOOP
  BEGIN
   IF a.expires_at IS NOT NULL AND a.expires_at<=clock_timestamp() THEN
    UPDATE public.app_announcements SET status='failed',last_error='expired_before_delivery' WHERE id=a.id;
    CONTINUE;
   END IF;
   INSERT INTO public.app_announcement_recipients(announcement_id,student_id)
   SELECT a.id,p.id FROM public.profiles p
   WHERE p.status='approved' AND (a.audience='all' OR (a.audience='selected' AND p.id=ANY(a.selected))
      OR (a.audience='paid' AND lockdin_private.membership_state(p.id)->>'paidUntil' IS NOT NULL) OR (a.audience='free' AND NOT lockdin_private.has_premium(p.id)))
   ON CONFLICT DO NOTHING;
   UPDATE public.app_announcements SET status='sent',sent_at=clock_timestamp(),last_error=NULL,retry_at=NULL WHERE id=a.id;
   delivered:=delivered+1;
  EXCEPTION WHEN OTHERS THEN
   UPDATE public.app_announcements SET attempts=attempts+1,last_error=SQLSTATE,
    status=CASE WHEN attempts>=4 THEN 'failed' ELSE 'scheduled' END,
    retry_at=clock_timestamp()+make_interval(mins=>least(15,(1<<attempts))) WHERE id=a.id;
  END;
 END LOOP;
 RETURN delivered;
END $$;
CREATE OR REPLACE FUNCTION lockdin_private.battle_paid(p_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_student AND lockdin_private.has_premium(p_student)
 AND EXISTS(SELECT 1 FROM auth.users u JOIN auth.identities i ON i.user_id=u.id WHERE u.id=p.id AND u.email_confirmed_at IS NOT NULL
   AND i.provider='google' AND i.identity_data->'email_verified'='true'::jsonb AND lower(i.identity_data->>'email')=lower(u.email)))
$$;
CREATE OR REPLACE FUNCTION public.rescue_gate(p_student uuid,p_subject uuid,p_window jsonb DEFAULT '{}',p_active boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE g public.rescue_settings;
DECLARE s public.rescue_subjects;
DECLARE current_time_utc timestamptz := statement_timestamp();
DECLARE opens timestamptz;
DECLARE closes timestamptz;
DECLARE state text;
BEGIN
  IF NOT EXISTS(SELECT FROM public.profiles WHERE id=p_student AND status='approved')
    OR NOT lockdin_private.has_premium(p_student)
  THEN RETURN jsonb_build_object('state','subscription','history',false); END IF;
  SELECT * INTO g FROM public.rescue_settings WHERE id;
  IF NOT g.enabled OR g.override='closed' THEN RETURN jsonb_build_object('state','disabled','history',false); END IF;
  IF p_subject IS NOT NULL THEN
    SELECT rs.* INTO s FROM public.rescue_subjects rs JOIN public.subjects subject ON subject.id=rs.subject_id
    WHERE rs.subject_id=p_subject AND subject.status='published';
    IF NOT FOUND OR NOT s.enabled THEN RETURN jsonb_build_object('state','disabled','history',false); END IF;
  END IF;
  opens := greatest(CASE WHEN g.override='schedule' THEN g.opens_at END,s.opens_at,(p_window->>'opensAt')::timestamptz);
  closes := least(CASE WHEN g.override='schedule' THEN g.closes_at END,s.closes_at,(p_window->>'closesAt')::timestamptz);
  state := CASE
    WHEN closes IS NOT NULL AND current_time_utc>=closes AND (NOT p_active OR current_time_utc>=closes+make_interval(mins=>g.grace_minutes)) THEN 'closed'
    WHEN opens IS NOT NULL AND current_time_utc<opens THEN CASE WHEN g.show_countdown THEN 'scheduled' ELSE 'hidden' END
    ELSE 'open' END;
  RETURN jsonb_build_object('state',state,'opensAt',CASE WHEN state='scheduled' THEN opens END,
    'history',state='open' OR (state='closed' AND g.show_history));
END $$;


CREATE TABLE public.membership_ai_budget (
  day date NOT NULL,
  scope text NOT NULL,
  requests integer NOT NULL,
  tokens bigint NOT NULL,
  PRIMARY KEY (day,scope)
);
ALTER TABLE public.membership_ai_budget ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.membership_ai_budget FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.membership_ai_budget TO service_role;

CREATE FUNCTION public.membership_ai_reserve(p_student uuid,p_tokens integer,p_user_requests integer,
  p_user_tokens bigint,p_shared_requests integer,p_shared_tokens bigint)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
DECLARE student_scope text := coalesce(p_student::text,'admin');
BEGIN
  IF least(p_tokens,p_user_requests,p_user_tokens,p_shared_requests,p_shared_tokens)<1 THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('membership-ai-budget',0));
  IF p_tokens>least(p_user_tokens,p_shared_tokens) OR EXISTS (
    SELECT FROM public.membership_ai_budget b WHERE b.day=today AND (
      (scope='all' AND (requests>=p_shared_requests OR tokens+p_tokens>p_shared_tokens)) OR
      (scope=student_scope AND (requests>=p_user_requests OR tokens+p_tokens>p_user_tokens)))
  ) THEN RETURN false; END IF;
  INSERT INTO public.membership_ai_budget AS b(day,scope,requests,tokens)
  VALUES(today,'all',1,p_tokens),(today,student_scope,1,p_tokens)
  ON CONFLICT(day,scope) DO UPDATE SET requests=b.requests+1,tokens=b.tokens+excluded.tokens;
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.membership_ai_reserve(uuid,integer,integer,bigint,integer,bigint)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_ai_reserve(uuid,integer,integer,bigint,integer,bigint) TO service_role;

CREATE FUNCTION public.membership_admin(p_actor text,p_action text,p_id text,p_data jsonb)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE selected uuid;
DECLARE audience uuid[];
DECLARE cohort integer;
DECLARE opens timestamptz;
DECLARE closes timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('membership-checkout',0));
  CASE p_action
    WHEN 'plan-draft' THEN
      UPDATE public.membership_plans SET draft=p_data WHERE id=p_id;
    WHEN 'plan-publish' THEN
      UPDATE public.membership_plans SET published=draft,draft=NULL,revision=revision+1
      WHERE id=p_id AND draft IS NOT NULL;
    WHEN 'campaign-save' THEN
      opens := (p_data->>'starts_at')::timestamptz;
      closes := (p_data->>'expires_at')::timestamptz;
      IF (opens IS NULL) <> (closes IS NULL) OR (opens IS NOT NULL AND
        (closes AT TIME ZONE 'Asia/Kolkata')::date - (opens AT TIME ZONE 'Asia/Kolkata')::date <> 15)
      THEN RAISE EXCEPTION 'invalid campaign dates'; END IF;
      UPDATE public.membership_campaign SET enabled=(p_data->>'enabled')::boolean,title=p_data->>'title',
        description=p_data->>'description',starts_at=opens,expires_at=closes;
    WHEN 'campaign-end' THEN
      UPDATE public.membership_campaign SET enabled=false;
    WHEN 'promotion-save' THEN
      selected := coalesce(p_id::uuid,gen_random_uuid());
      cohort := (p_data->>'cohort')::integer;
      IF cohort IS NOT NULL THEN
        -- Profiles have creation timestamps. Materialize this membership so later approvals do not alter it.
        SELECT coalesce(array_agg(id),'{}') INTO audience FROM (
          SELECT id FROM public.profiles WHERE status='approved' ORDER BY created_at,id LIMIT cohort
        ) approved;
      ELSIF jsonb_typeof(p_data->'eligible')='array' THEN
        SELECT coalesce(array_agg(value::uuid),'{}') INTO audience FROM jsonb_array_elements_text(p_data->'eligible');
        IF EXISTS(SELECT FROM unnest(audience) a(id)
          WHERE NOT EXISTS(SELECT FROM public.profiles WHERE profiles.id=a.id AND status='approved'))
        THEN RAISE EXCEPTION 'invalid audience'; END IF;
      END IF;
      INSERT INTO public.membership_promotions(id,name,headline,description,code,mode,value,enabled,banner,
        plans,starts_at,expires_at,max_total,max_student,minimum,first_purchase,priority,stackable,eligible)
      VALUES(selected,p_data->>'name',p_data->>'headline',p_data->>'description',p_data->>'code',
        p_data->>'mode',(p_data->>'value')::integer,(p_data->>'enabled')::boolean,(p_data->>'banner')::boolean,
        ARRAY(SELECT jsonb_array_elements_text(p_data->'plans')),
        (p_data->>'starts_at')::timestamptz,(p_data->>'expires_at')::timestamptz,
        (p_data->>'max_total')::integer,(p_data->>'max_student')::integer,(p_data->>'minimum')::integer,
        (p_data->>'first_purchase')::boolean,(p_data->>'priority')::integer,(p_data->>'stackable')::boolean,audience)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,headline=excluded.headline,description=excluded.description,
        code=excluded.code,mode=excluded.mode,value=excluded.value,enabled=excluded.enabled,banner=excluded.banner,
        plans=excluded.plans,starts_at=excluded.starts_at,expires_at=excluded.expires_at,max_total=excluded.max_total,
        max_student=excluded.max_student,minimum=excluded.minimum,first_purchase=excluded.first_purchase,
        priority=excluded.priority,stackable=excluded.stackable,eligible=excluded.eligible;
      p_id := selected::text;
    WHEN 'promotion-archive' THEN
      UPDATE public.membership_promotions SET archived=true,enabled=false WHERE id=p_id::uuid;
    WHEN 'grant-add' THEN
      IF NOT EXISTS(SELECT FROM public.profiles WHERE id=(p_data->>'student_id')::uuid AND status='approved')
      THEN RAISE EXCEPTION 'student is not approved'; END IF;
      INSERT INTO public.membership_grants(student_id,reason,actor,starts_at,expires_at)
      VALUES((p_data->>'student_id')::uuid,p_data->>'reason',p_actor,
        (p_data->>'starts_at')::timestamptz,(p_data->>'expires_at')::timestamptz)
      RETURNING id INTO selected;
      p_id := selected::text;
    WHEN 'grant-revoke' THEN
      UPDATE public.membership_grants SET revoked_at=now() WHERE id=p_id::uuid AND revoked_at IS NULL;
    ELSE RAISE EXCEPTION 'invalid membership action';
  END CASE;
  IF NOT FOUND THEN RAISE EXCEPTION 'membership record was not found'; END IF;
  INSERT INTO public.membership_audit(actor,action,record_id,detail)
    VALUES(p_actor,p_action,p_id,p_data-'eligible'-'code');
END
$$;
REVOKE ALL ON FUNCTION public.membership_admin(text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_admin(text,text,text,jsonb) TO service_role;


CREATE FUNCTION public.membership_report(p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  WITH students AS (
    SELECT p.status,lockdin_private.membership_state(p.id) AS member
    FROM public.profiles p WHERE p.role='student'
  ), captured AS (
    SELECT * FROM public.membership_purchases WHERE captured_at IS NOT NULL
      AND (p_start IS NULL OR captured_at>=p_start) AND (p_end IS NULL OR captured_at<p_end)
  ), trial AS (
    SELECT DISTINCT student_id FROM public.membership_campaign_visits
    WHERE (p_start IS NULL OR first_seen_at>=p_start) AND (p_end IS NULL OR first_seen_at<p_end)
  )
  SELECT jsonb_build_object(
    'registered',(SELECT count(*) FROM students),
    'approved',(SELECT count(*) FROM students WHERE status='approved'),
    'free',(SELECT count(*) FROM students WHERE status='approved' AND member->>'premium'='false'),
    'trialActive',(SELECT count(*) FROM students WHERE member->>'trial' IS NOT NULL),
    'trialReached',(SELECT count(*) FROM trial),
    'trialConverted',(SELECT count(*) FROM trial WHERE EXISTS(
      SELECT FROM public.membership_purchases p WHERE p.student_id=trial.student_id AND p.state IN ('captured','disputed'))),
    'paid',(SELECT count(*) FROM students WHERE status='approved' AND member->>'paidUntil' IS NOT NULL),
    'expired',(SELECT count(*) FROM students WHERE member->>'expiredAt' IS NOT NULL AND member->>'paidUntil' IS NULL AND member->>'scheduledAt' IS NULL),
    'expiring',(SELECT count(*) FROM students WHERE (member->>'paidUntil')::timestamptz<=now()+interval '7 days'),
    'gross',(SELECT coalesce(sum(amount),0) FROM captured),
    'refunds',(SELECT coalesce(sum(refunded_amount),0) FROM captured),
    'fees',(SELECT sum(fee) FROM captured),
    'net',(SELECT CASE WHEN count(*)=count(fee) AND count(*) FILTER (WHERE state='charged_back')=0
      THEN coalesce(sum(amount-refunded_amount-fee),0) END FROM captured),
    'pending',(SELECT count(*) FROM public.membership_purchases WHERE state IN ('creating','pending')),
    'review',(SELECT count(*) FROM public.membership_purchases WHERE state IN ('disputed','refund_review','charged_back')
      OR (refunded_amount>0 AND refunded_amount<amount)),
    'byPlan',(SELECT coalesce(jsonb_object_agg(plan,n),'{}') FROM
      (SELECT snapshot->>'planId' AS plan,count(*) AS n FROM captured GROUP BY 1) plans),
    'redemptions',(SELECT coalesce(jsonb_object_agg(promotion_id,n),'{}') FROM (
      SELECT r.promotion_id,count(*) AS n FROM public.membership_redemptions r
      JOIN captured c ON c.id=r.purchase_id WHERE r.state='used' GROUP BY r.promotion_id
    ) used)
  )
$$;
REVOKE ALL ON FUNCTION public.membership_report(timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_report(timestamptz,timestamptz) TO service_role;


CREATE FUNCTION public.membership_bind_order(p_receipt uuid,p_order text,p_amount integer,p_currency text)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF p_order !~ '^order_[a-zA-Z0-9]+$' OR p_currency IS DISTINCT FROM 'INR' THEN RETURN false; END IF;
  UPDATE public.membership_purchases SET provider_order=p_order,
    state=CASE WHEN state='creating' THEN 'pending' ELSE state END
  WHERE id=p_receipt AND amount=p_amount AND provider_order IS NULL AND state IN ('creating','expired');
  RETURN FOUND OR EXISTS(
    SELECT FROM public.membership_purchases WHERE id=p_receipt AND amount=p_amount AND provider_order=p_order
  );
END
$$;
REVOKE ALL ON FUNCTION public.membership_bind_order(uuid,text,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_bind_order(uuid,text,integer,text) TO service_role;
