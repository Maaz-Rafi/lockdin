CREATE TABLE public.rescue_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  enabled boolean NOT NULL DEFAULT false,
  opens_at timestamptz, closes_at timestamptz,
  override text NOT NULL DEFAULT 'schedule' CHECK(override IN ('schedule','open','closed')),
  show_countdown boolean NOT NULL DEFAULT true,
  show_history boolean NOT NULL DEFAULT false,
  grace_minutes integer NOT NULL DEFAULT 0 CHECK(grace_minutes BETWEEN 0 AND 30),
  CHECK(opens_at IS NULL OR closes_at IS NULL OR opens_at<closes_at)
);
INSERT INTO public.rescue_settings DEFAULT VALUES;
CREATE TABLE public.rescue_subjects (
  subject_id uuid PRIMARY KEY REFERENCES public.subjects(id),
  enabled boolean NOT NULL DEFAULT false,
  opens_at timestamptz, closes_at timestamptz,
  draft jsonb NOT NULL DEFAULT '{}',
  published jsonb,
  CHECK(opens_at IS NULL OR closes_at IS NULL OR opens_at<closes_at)
);
CREATE TABLE public.rescue_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id),
  name text NOT NULL, mime text NOT NULL, size integer NOT NULL CHECK(size BETWEEN 1 AND 20971520),
  purpose text NOT NULL CHECK(purpose IN ('pack','audio','quiz','key','illustration')),
  verified boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.rescue_papers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id),
  draft jsonb NOT NULL DEFAULT '{}',
  active_version uuid,
  archived boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.rescue_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id uuid NOT NULL REFERENCES public.rescue_papers(id),
  definition jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rescue_papers ADD FOREIGN KEY(active_version) REFERENCES public.rescue_versions(id);
CREATE TABLE public.rescue_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id),
  paper_id uuid NOT NULL REFERENCES public.rescue_papers(id),
  version_id uuid NOT NULL REFERENCES public.rescue_versions(id),
  attempt_no integer NOT NULL,
  request_id uuid NOT NULL,
  state text NOT NULL CHECK(state IN ('active','paused','submitted')),
  remaining integer NOT NULL CHECK(remaining>=0),
  deadline timestamptz,
  revision integer NOT NULL DEFAULT 0,
  answers jsonb NOT NULL DEFAULT '{}',
  submitted_at timestamptz,
  submission_reason text,
  evaluation jsonb,
  evaluation_token uuid,
  evaluation_until timestamptz,
  evaluation_failed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(student_id,paper_id,attempt_no), UNIQUE(student_id,request_id)
);
CREATE UNIQUE INDEX rescue_one_active_attempt ON public.rescue_attempts(student_id,paper_id) WHERE state<>'submitted';
CREATE INDEX rescue_due_attempt ON public.rescue_attempts(deadline) WHERE state='active';
CREATE INDEX rescue_versions_paper ON public.rescue_versions(paper_id);
CREATE INDEX rescue_papers_subject ON public.rescue_papers(subject_id);
CREATE TABLE public.rescue_checks (
 student_id uuid NOT NULL REFERENCES public.profiles(id),
 subject_id uuid NOT NULL REFERENCES public.rescue_subjects(subject_id),
 item_id uuid NOT NULL,
 PRIMARY KEY(student_id,subject_id,item_id)
);

INSERT INTO storage.buckets(id,name,public,file_size_limit)
VALUES ('rescue-private','rescue-private',false,20971520);

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['rescue_settings','rescue_subjects','rescue_files','rescue_papers','rescue_versions','rescue_attempts','rescue_checks'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',relation);
    EXECUTE format('REVOKE ALL ON public.%I FROM public, anon, authenticated',relation);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role',relation);
  END LOOP;
END $$;

CREATE FUNCTION public.rescue_gate(p_student uuid,p_subject uuid,p_window jsonb DEFAULT '{}',p_active boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE g public.rescue_settings;
DECLARE s public.rescue_subjects;
DECLARE current_time_utc timestamptz := statement_timestamp();
DECLARE opens timestamptz;
DECLARE closes timestamptz;
DECLARE state text;
BEGIN
  IF NOT EXISTS(SELECT FROM public.profiles WHERE id=p_student AND status='approved')
    OR NOT EXISTS(SELECT FROM public.subscription_entitlements WHERE student_id=p_student
        AND revoked_at IS NULL AND starts_at<=current_time_utc AND expires_at>current_time_utc)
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

CREATE FUNCTION public.rescue_publish_paper(p_paper uuid,p_expected timestamptz,p_definition jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE new_version uuid;
BEGIN
  PERFORM 1 FROM public.rescue_papers WHERE id=p_paper AND updated_at=p_expected AND NOT archived FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO public.rescue_versions(paper_id,definition) VALUES(p_paper,p_definition) RETURNING id INTO new_version;
  UPDATE public.rescue_papers SET active_version=new_version,updated_at=clock_timestamp() WHERE id=p_paper;
  RETURN new_version;
END $$;

CREATE FUNCTION public.rescue_start(p_student uuid,p_paper uuid,p_request uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE paper public.rescue_papers;
DECLARE version public.rescue_versions;
DECLARE attempt_id uuid;
DECLARE number integer;
DECLARE seconds integer;
DECLARE now_at timestamptz := clock_timestamp();
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_student::text||p_paper::text,420617));
  SELECT id INTO attempt_id FROM public.rescue_attempts WHERE student_id=p_student AND request_id=p_request AND paper_id=p_paper;
  IF FOUND THEN RETURN attempt_id; END IF;
  SELECT * INTO paper FROM public.rescue_papers WHERE id=p_paper AND NOT archived FOR SHARE;
  SELECT * INTO version FROM public.rescue_versions WHERE id=paper.active_version;
  IF version.id IS NULL OR public.rescue_gate(p_student,paper.subject_id,version.definition)->>'state'<>'open'
  THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='This mock exam is unavailable.'; END IF;
  UPDATE public.rescue_attempts SET state='submitted',remaining=0,submitted_at=deadline,submission_reason='expired',updated_at=now_at
    WHERE student_id=p_student AND paper_id=p_paper AND state='active' AND deadline<=now_at;
  SELECT id INTO attempt_id FROM public.rescue_attempts WHERE student_id=p_student AND paper_id=p_paper AND state<>'submitted';
  IF FOUND THEN RETURN attempt_id; END IF;
  SELECT coalesce(max(attempt_no),0)+1 INTO number FROM public.rescue_attempts WHERE student_id=p_student AND paper_id=p_paper;
  IF number>(version.definition->>'attemptLimit')::integer
  THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='The attempt limit has been reached.'; END IF;
  seconds := (version.definition->>'duration')::integer * 60;
  INSERT INTO public.rescue_attempts(student_id,paper_id,version_id,attempt_no,request_id,state,remaining,deadline)
  VALUES(p_student,p_paper,version.id,number,p_request,'active',seconds,now_at+make_interval(secs=>seconds)) RETURNING id INTO attempt_id;
  RETURN attempt_id;
END $$;

CREATE FUNCTION public.rescue_attempt_change(p_student uuid,p_attempt uuid,p_action text,p_revision integer DEFAULT NULL,p_answers jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE a public.rescue_attempts;
DECLARE paper public.rescue_papers;
DECLARE definition jsonb;
DECLARE now_at timestamptz;
DECLARE gate jsonb;
BEGIN
  SELECT * INTO a FROM public.rescue_attempts WHERE id=p_attempt AND student_id=p_student FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','missing'); END IF;
  now_at := clock_timestamp();
  SELECT * INTO paper FROM public.rescue_papers WHERE id=a.paper_id;
  SELECT v.definition INTO definition FROM public.rescue_versions v WHERE v.id=a.version_id;
  gate := public.rescue_gate(p_student,paper.subject_id,definition,a.state='active');
  IF a.state='active' AND a.deadline<=now_at THEN
    UPDATE public.rescue_attempts SET state='submitted',remaining=0,submitted_at=a.deadline,submission_reason='expired',updated_at=now_at
      WHERE id=a.id RETURNING * INTO a;
  END IF;
  IF a.state='submitted' THEN
    IF NOT (gate->>'history')::boolean THEN RETURN jsonb_build_object('error','closed'); END IF;
    RETURN to_jsonb(a);
  END IF;
  IF paper.archived OR public.rescue_gate(p_student,paper.subject_id,definition,a.state='active')->>'state'<>'open'
  THEN RETURN jsonb_build_object('error','closed'); END IF;
  IF p_action='read' THEN RETURN to_jsonb(a); END IF;
  IF a.revision IS DISTINCT FROM p_revision THEN RETURN jsonb_build_object('error','stale'); END IF;
  IF p_action='resume' AND a.state='paused' THEN
    UPDATE public.rescue_attempts SET state='active',deadline=now_at+make_interval(secs=>a.remaining),
      revision=a.revision+1,updated_at=now_at WHERE id=a.id RETURNING * INTO a;
  ELSIF p_action IN ('save','pause','submit') AND a.state='active' AND p_answers IS NOT NULL THEN
    UPDATE public.rescue_attempts SET answers=p_answers,revision=a.revision+1,updated_at=now_at,
      state=CASE p_action WHEN 'pause' THEN 'paused' WHEN 'submit' THEN 'submitted' ELSE 'active' END,
      remaining=greatest(0,ceil(extract(epoch FROM (a.deadline-now_at)))::integer),
      deadline=CASE WHEN p_action='save' THEN a.deadline END,
      submitted_at=CASE WHEN p_action='submit' THEN now_at END,
      submission_reason=CASE WHEN p_action='submit' THEN 'manual' END
    WHERE id=a.id RETURNING * INTO a;
  ELSE RETURN jsonb_build_object('error','state');
  END IF;
  RETURN to_jsonb(a);
END $$;

REVOKE ALL ON FUNCTION public.rescue_gate(uuid,uuid,jsonb,boolean), public.rescue_publish_paper(uuid,timestamptz,jsonb),
  public.rescue_start(uuid,uuid,uuid), public.rescue_attempt_change(uuid,uuid,text,integer,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rescue_gate(uuid,uuid,jsonb,boolean), public.rescue_publish_paper(uuid,timestamptz,jsonb),
  public.rescue_start(uuid,uuid,uuid), public.rescue_attempt_change(uuid,uuid,text,integer,jsonb) TO service_role;
CREATE FUNCTION public.rescue_expire_attempts() RETURNS void
LANGUAGE sql SET search_path='' AS $$
  UPDATE public.rescue_attempts SET state='submitted',remaining=0,submitted_at=deadline,
    submission_reason='expired',updated_at=statement_timestamp()
  WHERE state='active' AND deadline<=statement_timestamp();
$$;
REVOKE ALL ON FUNCTION public.rescue_expire_attempts() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rescue_expire_attempts() TO service_role;
DO $$
BEGIN
  IF to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL THEN
    PERFORM cron.schedule('lockdin-rescue-expire','* * * * *','SELECT public.rescue_expire_attempts()');
  END IF;
END $$;
ALTER TABLE public.rescue_files ADD COLUMN render_state text NOT NULL DEFAULT 'none'
  CHECK(render_state IN ('none','queued','processing','ready','failed'));
ALTER TABLE public.rescue_files ADD COLUMN render_lease uuid, ADD COLUMN render_until timestamptz,
  ADD COLUMN page_count integer NOT NULL DEFAULT 0 CHECK(page_count BETWEEN 0 AND 40);
CREATE INDEX rescue_render_queue ON public.rescue_files(created_at) WHERE purpose='quiz' AND verified;
