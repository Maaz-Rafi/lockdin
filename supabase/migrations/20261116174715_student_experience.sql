CREATE TABLE public.student_introduction (
  student_id uuid PRIMARY KEY REFERENCES public.profiles ON DELETE CASCADE,
  outcome text NOT NULL CHECK (outcome IN ('completed','skipped')),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.student_introduction_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT true,
  steps jsonb CHECK (jsonb_typeof(steps) = 'array' AND jsonb_array_length(steps) = 3)
);
INSERT INTO public.student_introduction_settings DEFAULT VALUES;

CREATE TABLE public.student_feedback (
  id uuid PRIMARY KEY,
  student_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('technical','material','quiz','ai','subscription','suggestion','general','other')),
  feature text NOT NULL CHECK (feature IN ('website','vault','quiz','study','rescue','premium','community','battle')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 4000),
  page text,
  extra_reference text CHECK (length(extra_reference) <= 500),
  reference uuid,
  question_index integer CHECK (question_index BETWEEN 0 AND 59),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','review','resolved','closed')),
  response text CHECK (length(response) <= 2000),
  has_image boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX student_feedback_owner ON public.student_feedback (student_id, created_at DESC, id DESC);
CREATE INDEX student_feedback_newest ON public.student_feedback (created_at DESC, id DESC);
CREATE INDEX student_feedback_status ON public.student_feedback (status, created_at DESC);
CREATE INDEX student_feedback_category ON public.student_feedback (category, created_at DESC);
CREATE INDEX student_feedback_feature ON public.student_feedback (feature, created_at DESC);

CREATE TABLE public.student_feedback_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.student_feedback ON DELETE CASCADE,
  actor text NOT NULL,
  status text NOT NULL CHECK (status IN ('new','review','resolved','closed')),
  note text CHECK (length(note) <= 2000),
  resolution text CHECK (length(resolution) <= 2000),
  response text CHECK (length(response) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX student_feedback_change_history ON public.student_feedback_changes (report_id, created_at DESC, id DESC);

DO $$ DECLARE target text; BEGIN
  FOREACH target IN ARRAY ARRAY['student_introduction','student_introduction_settings','student_feedback','student_feedback_changes'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',target);
    EXECUTE format('REVOKE ALL ON public.%I FROM public,anon,authenticated',target);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO service_role',target);
  END LOOP;
END $$;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('student-feedback-images','student-feedback-images',false,2097152,ARRAY['image/webp']);

ALTER TABLE public.app_inbox_events
  DROP CONSTRAINT app_inbox_events_kind_check,
  ADD CONSTRAINT app_inbox_events_kind_check CHECK (
    kind IN ('battle_join','battle_ready','battle_result','membership_purchase','feedback_response')
  );

CREATE FUNCTION public.submit_student_feedback(p_student uuid,p_id uuid,p_category text,p_title text,p_description text,p_extra text,p_context jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE saved public.student_feedback;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('student-feedback:' || p_student::text,0));
  SELECT * INTO saved FROM public.student_feedback WHERE id=p_id AND student_id=p_student;
  IF saved.id IS NOT NULL THEN RETURN jsonb_build_object('id',saved.id,'has_image',saved.has_image); END IF;
  IF NOT public.learning_rate_limit('student-feedback:' || p_student::text,5,3600) THEN
    RAISE EXCEPTION 'Too many reports. Try again later.' USING ERRCODE='P0429';
  END IF;
  IF EXISTS(SELECT 1 FROM public.student_feedback
    WHERE student_id=p_student AND created_at>now()-interval '24 hours' AND category=p_category
      AND lower(title)=lower(p_title) AND lower(description)=lower(p_description)
      AND reference IS NOT DISTINCT FROM (p_context->>'reference')::uuid) THEN
    RAISE EXCEPTION 'Duplicate feedback' USING ERRCODE='23505';
  END IF;
  INSERT INTO public.student_feedback(id,student_id,category,title,description,extra_reference,page,feature,reference,question_index)
  VALUES(p_id,p_student,p_category,p_title,p_description,p_extra,p_context->>'page',p_context->>'feature',
    (p_context->>'reference')::uuid,(p_context->>'question_index')::integer);
  RETURN jsonb_build_object('id',p_id,'has_image',false);
END $$;

CREATE FUNCTION public.update_student_feedback(p_id uuid,p_revision integer,p_actor text,p_status text,p_note text,p_resolution text,p_response text)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE report public.student_feedback; change_id uuid;
BEGIN
  UPDATE public.student_feedback SET status=p_status, updated_at=now(), revision=revision+1,
    response=coalesce(p_response,response)
  WHERE id=p_id AND revision=p_revision RETURNING * INTO report;
  IF report.id IS NULL THEN RETURN false; END IF;
  INSERT INTO public.student_feedback_changes(report_id,actor,status,note,resolution,response)
  VALUES(p_id,p_actor,p_status,p_note,p_resolution,p_response) RETURNING id INTO change_id;
  IF p_response IS NOT NULL THEN
    INSERT INTO public.app_inbox_events(student_id,kind,reference) VALUES(report.student_id,'feedback_response',change_id);
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION public.student_feedback_counts() RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT jsonb_build_object('total',count(*),'new',count(*) FILTER(WHERE status='new'),
    'review',count(*) FILTER(WHERE status='review'),'resolved',count(*) FILTER(WHERE status='resolved'),
    'categories',(SELECT coalesce(jsonb_object_agg(category,total),'{}') FROM
      (SELECT category,count(*) AS total FROM public.student_feedback GROUP BY category ORDER BY total DESC,category LIMIT 3) ranked))
  FROM public.student_feedback
$$;

REVOKE ALL ON FUNCTION public.submit_student_feedback(uuid,uuid,text,text,text,text,jsonb),
  public.update_student_feedback(uuid,integer,text,text,text,text,text), public.student_feedback_counts()
  FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_student_feedback(uuid,uuid,text,text,text,text,jsonb),
  public.update_student_feedback(uuid,integer,text,text,text,text,text), public.student_feedback_counts() TO service_role;


CREATE OR REPLACE FUNCTION lockdin_private.inbox_items(p_student uuid)
RETURNS TABLE(key text, kind text, title text, description text, href text, created_at timestamptz, read_at timestamptz)
LANGUAGE sql STABLE SET search_path='' AS $$
 WITH items AS (
  SELECT 'a:'||a.id AS key,a.category AS kind,a.title,a.body AS description,a.destination AS href,a.sent_at AS created_at,NULL::timestamptz AS room_read
  FROM public.app_announcement_recipients ar JOIN public.app_announcements a ON a.id=ar.announcement_id
  WHERE ar.student_id=p_student AND a.status='sent' AND (a.expires_at IS NULL OR a.expires_at>now())
  UNION ALL
  SELECT 'c:'||m.id,'community',
    CASE WHEN bool_or(n.kind='mention') THEN 'Community mention' ELSE 'Community reply' END,
    CASE WHEN bool_or(n.kind='mention') THEN 'Someone mentioned you in Community.' ELSE 'Someone replied to your message.' END,
    '/community?space='||m.space_id||'&message='||m.id,max(n.created_at),s.read_at
  FROM public.hub_notifications n JOIN public.hub_messages m ON m.id=n.message_id
  LEFT JOIN public.hub_read_state s ON s.space_id=m.space_id AND s.student_id=p_student
  LEFT JOIN public.hub_preferences pref ON pref.student_id=p_student
  WHERE n.student_id=p_student AND m.deleted_at IS NULL AND NOT coalesce(s.muted,false) AND coalesce(pref.notifications,true)
    AND NOT EXISTS(SELECT 1 FROM public.hub_hidden h WHERE h.student_id=p_student AND h.hidden_id=m.author_id)
    AND lockdin_private.hub_can_read(p_student,m.space_id)
  GROUP BY m.id,m.space_id,s.read_at
  UNION ALL
  SELECT 'b:'||e.id,CASE WHEN e.kind='membership_purchase' THEN 'billing' WHEN e.kind='feedback_response' THEN 'feedback' ELSE 'battle' END,
    CASE e.kind WHEN 'battle_join' THEN 'Opponent joined' WHEN 'battle_ready' THEN 'Battle ready' WHEN 'membership_purchase' THEN 'Premium purchase confirmed' WHEN 'feedback_response' THEN 'Your feedback has a response' ELSE 'Battle result' END,
    CASE e.kind WHEN 'battle_join' THEN 'Your opponent is in the waiting room.' WHEN 'battle_ready' THEN 'Both players are ready.' WHEN 'membership_purchase' THEN 'Your payment was verified. View your plan and dates in My Subscription.' WHEN 'feedback_response' THEN 'Open My Reports to read the response.' ELSE 'Your match results are available.' END,
    CASE WHEN e.kind='membership_purchase' THEN '/my-subscription' WHEN e.kind='feedback_response' THEN '/feedback?id='||fc.report_id
         ELSE '/arena/'||e.reference||CASE WHEN e.kind='battle_result' THEN '/results' ELSE '' END END,e.created_at,NULL
  FROM public.app_inbox_events e LEFT JOIN public.student_feedback_changes fc ON e.kind='feedback_response' AND fc.id=e.reference WHERE e.student_id=p_student AND (e.kind<>'feedback_response' OR EXISTS(SELECT 1 FROM public.student_feedback f WHERE f.id=fc.report_id AND f.student_id=p_student))
 )
 SELECT i.key,i.kind,i.title,i.description,i.href,i.created_at,
    coalesce(r.read_at,CASE WHEN i.room_read>=i.created_at THEN i.room_read END)
 FROM items i LEFT JOIN public.app_inbox_receipts r ON r.student_id=p_student AND r.item=i.key
 WHERE r.dismissed_at IS NULL AND EXISTS(SELECT 1 FROM public.profiles WHERE id=p_student AND status='approved')
$$;
