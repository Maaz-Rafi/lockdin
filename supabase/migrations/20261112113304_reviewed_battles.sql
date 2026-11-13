CREATE TABLE public.battle_bank (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 subject_id uuid NOT NULL REFERENCES public.subjects,
 chapter_id uuid NOT NULL REFERENCES public.units,
 topic_id uuid REFERENCES public.topics,
 difficulty text NOT NULL CHECK(difficulty IN ('easy','medium','hard')),
 question text NOT NULL CHECK(length(btrim(question)) BETWEEN 1 AND 650),
 options text[] NOT NULL CHECK(cardinality(options)=4),
 correct integer NOT NULL CHECK(correct BETWEEN 0 AND 3),
 explanation text NOT NULL CHECK(length(btrim(explanation)) BETWEEN 1 AND 1200),
 source jsonb NOT NULL CHECK(jsonb_typeof(source)='object'),
 evidence_excerpt text NOT NULL DEFAULT '' CHECK(length(evidence_excerpt)<=220),
 fingerprint text NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','retired')),
 reviewed_by text,
 reviewed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(subject_id,difficulty,fingerprint)
);
CREATE INDEX battle_bank_scope ON public.battle_bank(subject_id,difficulty,chapter_id,topic_id,status);
CREATE UNIQUE INDEX battle_bank_approved_stem ON public.battle_bank(subject_id,fingerprint) WHERE status='approved';

CREATE TABLE public.battle_generation (
 scope text PRIMARY KEY,
 lease uuid NOT NULL DEFAULT gen_random_uuid(),
 expires_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'generating' CHECK(status IN ('generating','review','failed'))
);
CREATE TABLE public.ranked_battles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL,
 host uuid NOT NULL REFERENCES public.profiles,
 guest uuid REFERENCES public.profiles,
 subject_id uuid NOT NULL REFERENCES public.subjects,
 chapter_id uuid REFERENCES public.units,
 topic_id uuid REFERENCES public.topics,
 difficulty text NOT NULL CHECK(difficulty IN ('easy','medium','hard')),
 question_count integer NOT NULL CHECK(question_count IN (5,10,15)),
 timer integer NOT NULL CHECK(timer IN (30,45,60)),
 visibility text NOT NULL CHECK(visibility IN ('public','private')),
 invite_hash text UNIQUE,
 status text NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','active','completed','expired','forfeited')),
 host_ready boolean NOT NULL DEFAULT false,
 guest_ready boolean NOT NULL DEFAULT false,
 starts_at timestamptz,
 ended_at timestamptz,
 winner uuid REFERENCES public.profiles,
 host_score integer,
 guest_score integer,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
 UNIQUE(host,request_id),
 CHECK(guest IS DISTINCT FROM host),
 CHECK((visibility='private')=(invite_hash IS NOT NULL))
);
CREATE INDEX ranked_battle_lobby ON public.ranked_battles(created_at DESC) WHERE visibility='public';
CREATE INDEX ranked_battle_guest ON public.ranked_battles(guest,created_at DESC);
CREATE TABLE public.ranked_battle_questions (
 battle_id uuid REFERENCES public.ranked_battles ON DELETE CASCADE,
 round integer NOT NULL CHECK(round BETWEEN 0 AND 14),
 question_id uuid NOT NULL REFERENCES public.battle_bank,
 snapshot jsonb NOT NULL,
 PRIMARY KEY(battle_id,round),
 UNIQUE(battle_id,question_id)
);
CREATE TABLE public.ranked_battle_answers (
 battle_id uuid,
 round integer,
 student_id uuid REFERENCES public.profiles,
 choice integer NOT NULL CHECK(choice BETWEEN 0 AND 3),
 submitted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(battle_id,round,student_id),
 FOREIGN KEY(battle_id,round) REFERENCES public.ranked_battle_questions ON DELETE CASCADE
);
CREATE TABLE public.ranked_battle_reports (
 battle_id uuid,
 round integer,
 student_id uuid REFERENCES public.profiles,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(battle_id,round,student_id),
 FOREIGN KEY(battle_id,round) REFERENCES public.ranked_battle_questions ON DELETE CASCADE
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['battle_bank','battle_generation','ranked_battles','ranked_battle_questions','ranked_battle_answers','ranked_battle_reports'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM public,anon,authenticated',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO service_role',t);
 END LOOP;
END $$;

CREATE FUNCTION lockdin_private.battle_paid(p_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p JOIN public.subscription_entitlements e ON e.student_id=p.id
 WHERE p.id=p_student AND p.status='approved' AND e.revoked_at IS NULL AND e.starts_at<=now() AND e.expires_at>now()
 AND EXISTS(SELECT 1 FROM auth.users u JOIN auth.identities i ON i.user_id=u.id WHERE u.id=p.id AND u.email_confirmed_at IS NOT NULL
   AND i.provider='google' AND i.identity_data->'email_verified'='true'::jsonb AND lower(i.identity_data->>'email')=lower(u.email)))
$$;

CREATE FUNCTION lockdin_private.battle_receive(p_topic text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT lockdin_private.battle_paid(auth.uid()) AND
 (p_topic='battle:lobby' OR EXISTS(SELECT 1 FROM public.ranked_battles b
 WHERE p_topic='battle:'||b.id::text AND auth.uid() IN (b.host,b.guest)))
$$;

CREATE FUNCTION lockdin_private.battle_signal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL
   AND EXISTS(SELECT 1 FROM pg_inherits WHERE inhparent=to_regclass('realtime.messages')) THEN
   IF TG_TABLE_NAME='ranked_battles' THEN
     PERFORM realtime.send('{}'::jsonb,'changed','battle:'||NEW.id::text,true);
     IF NEW.visibility='public' THEN PERFORM realtime.send('{}'::jsonb,'changed','battle:lobby',true); END IF;
   ELSE
     PERFORM realtime.send('{}'::jsonb,'changed','battle:'||NEW.battle_id::text,true);
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER ranked_battle_signal AFTER INSERT OR UPDATE ON public.ranked_battles FOR EACH ROW EXECUTE FUNCTION lockdin_private.battle_signal();
CREATE TRIGGER ranked_battle_answer_signal AFTER INSERT ON public.ranked_battle_answers FOR EACH ROW EXECUTE FUNCTION lockdin_private.battle_signal();
DO $$ BEGIN
 IF to_regclass('realtime.messages') IS NOT NULL THEN
  EXECUTE 'CREATE POLICY battle_receive ON realtime.messages FOR SELECT TO authenticated USING (extension=''broadcast'' AND lockdin_private.battle_receive(realtime.topic()))';
  EXECUTE 'CREATE POLICY battle_receive_guard ON realtime.messages AS RESTRICTIVE FOR SELECT TO authenticated USING (coalesce(realtime.topic(),'''') NOT LIKE ''battle:%'' OR (extension=''broadcast'' AND lockdin_private.battle_receive(realtime.topic())))';
  EXECUTE 'CREATE POLICY battle_anon_guard ON realtime.messages AS RESTRICTIVE FOR SELECT TO anon USING (coalesce(realtime.topic(),'''') NOT LIKE ''battle:%'')';
  EXECUTE 'CREATE POLICY battle_publish_guard ON realtime.messages AS RESTRICTIVE FOR INSERT TO anon,authenticated WITH CHECK (coalesce(realtime.topic(),'''') NOT LIKE ''battle:%'')';
 END IF;
END $$;

CREATE FUNCTION lockdin_private.battle_source_current(p_subject uuid,p_chapter uuid,p_source jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.subjects WHERE id=p_subject AND status='published')
 AND EXISTS(SELECT 1 FROM public.units WHERE id=p_chapter AND subject_id=p_subject AND status='published')
 AND CASE WHEN p_source->>'version' IS NULL THEN EXISTS(
    SELECT 1 FROM public.topics WHERE id::text=p_source->>'id' AND unit_id=p_chapter AND status='published')
 ELSE EXISTS(SELECT 1 FROM public.resources r JOIN public.resource_versions v ON v.id=r.active_version_id
  WHERE r.id=p_source->>'id' AND r.subject_id=p_subject AND r.unit_id=p_chapter AND r.status='published'
  AND r.preview_enabled AND r.distribution_approved AND btrim(r.distribution_permission)<>'' AND r.is_ai_enabled
  AND v.id::text=p_source->>'version' AND v.status='ready') END
$$;

CREATE FUNCTION public.battle_create(p_student uuid,p_request uuid,p_config jsonb,p_invite_hash text)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE match_id uuid;
DECLARE subject uuid := (p_config->>'subject')::uuid;
DECLARE chapter uuid := (p_config->>'chapter')::uuid;
DECLARE topic uuid := (p_config->>'topic')::uuid;
DECLARE total integer := (p_config->>'count')::integer;
DECLARE chosen uuid[];
BEGIN
 IF NOT lockdin_private.battle_paid(p_student) THEN RAISE EXCEPTION 'An active subscription is required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_student::text,2091));
 SELECT id INTO match_id FROM public.ranked_battles WHERE host=p_student AND request_id=p_request;
 IF FOUND THEN
   IF NOT EXISTS(SELECT 1 FROM public.ranked_battles WHERE id=match_id AND subject_id=subject
    AND chapter_id IS NOT DISTINCT FROM chapter AND topic_id IS NOT DISTINCT FROM topic AND difficulty=p_config->>'difficulty'
    AND question_count=total AND timer=(p_config->>'timer')::integer AND visibility=p_config->>'visibility') THEN
    RAISE EXCEPTION 'Retry this battle with its original settings' USING ERRCODE='22023'; END IF;
   RETURN match_id;
 END IF;
 SELECT array_agg(q.id) INTO chosen FROM (
   SELECT b.id FROM public.battle_bank b WHERE b.subject_id=subject AND b.difficulty=p_config->>'difficulty'
   AND (chapter IS NULL OR b.chapter_id=chapter) AND (topic IS NULL OR b.topic_id=topic)
   AND b.status='approved' AND lockdin_private.battle_source_current(subject,b.chapter_id,b.source)
   ORDER BY random() LIMIT total FOR SHARE
 ) q;
 IF coalesce(cardinality(chosen),0)<>total THEN RETURN null; END IF;
 INSERT INTO public.ranked_battles(host,request_id,subject_id,chapter_id,topic_id,difficulty,question_count,timer,visibility,invite_hash)
 VALUES(p_student,p_request,subject,chapter,topic,p_config->>'difficulty',total,(p_config->>'timer')::integer,p_config->>'visibility',p_invite_hash)
 RETURNING id INTO match_id;
 INSERT INTO public.ranked_battle_questions(battle_id,round,question_id,snapshot)
 SELECT match_id,(x.ordinality-1)::integer,q.id,jsonb_build_object('question',q.question,'options',q.options,
  'correct',q.correct,'explanation',q.explanation,'source',q.source,'chapter',q.chapter_id)
 FROM unnest(chosen) WITH ORDINALITY x(id,ordinality) JOIN public.battle_bank q ON q.id=x.id;
 RETURN match_id;
END $$;

CREATE FUNCTION lockdin_private.battle_score(p_room uuid,p_student uuid,p_closed integer) RETURNS integer
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT count(*)::integer*100 FROM public.ranked_battle_answers a JOIN public.ranked_battle_questions q USING(battle_id,round)
 WHERE a.battle_id=p_room AND a.student_id=p_student AND a.round<p_closed AND a.choice=(q.snapshot->>'correct')::integer
$$;

CREATE FUNCTION public.battle_action(p_student uuid,p_action text,p_room uuid DEFAULT null,p_values jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE b public.ranked_battles;
DECLARE stamp timestamptz;
DECLARE final_at timestamptz;
DECLARE elapsed numeric;
DECLARE current_round integer;
DECLARE closed integer:=0;
DECLARE rival uuid;
DECLARE a_score integer;
DECLARE b_score integer;
DECLARE result jsonb;
DECLARE question jsonb;
DECLARE submitted integer := (p_values->>'round')::integer;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_student AND status='approved') THEN RAISE EXCEPTION 'Student access required' USING ERRCODE='42501'; END IF;
 IF p_action='join' AND NOT lockdin_private.battle_paid(p_student) THEN RAISE EXCEPTION 'An active subscription is required' USING ERRCODE='42501'; END IF;
 IF p_action='join' AND p_room IS NULL THEN
   SELECT id INTO p_room FROM public.ranked_battles WHERE invite_hash=p_values->>'invite_hash' AND expires_at>now();
 END IF;
 SELECT * INTO b FROM public.ranked_battles WHERE id=p_room FOR UPDATE;
 IF NOT FOUND OR (p_action<>'join' AND p_student IS DISTINCT FROM b.host AND p_student IS DISTINCT FROM b.guest)
  OR (p_action='join' AND b.visibility='private' AND p_student IS DISTINCT FROM b.host AND p_student IS DISTINCT FROM b.guest
    AND b.invite_hash IS DISTINCT FROM p_values->>'invite_hash') THEN
   RAISE EXCEPTION 'Battle not found' USING ERRCODE='P0002';
 END IF;
 stamp:=clock_timestamp();
 IF b.status='waiting' AND b.expires_at<=stamp THEN
  UPDATE public.ranked_battles SET status='expired',ended_at=stamp WHERE id=b.id RETURNING * INTO b;
 END IF;
 IF p_action='join' AND p_student IS DISTINCT FROM b.host AND p_student IS DISTINCT FROM b.guest THEN
   IF b.status<>'waiting' OR b.guest IS NOT NULL OR NOT lockdin_private.battle_paid(b.host) THEN
     RAISE EXCEPTION 'This battle is no longer accepting opponents' USING ERRCODE='23514';
   END IF;
   UPDATE public.ranked_battles SET guest=p_student WHERE id=b.id RETURNING * INTO b;
   INSERT INTO public.app_inbox_events(student_id,kind,reference) VALUES(b.host,'battle_join',b.id) ON CONFLICT DO NOTHING;
 END IF;
 IF b.starts_at IS NOT NULL THEN
  final_at:=b.starts_at+make_interval(secs=>(b.timer+5)*b.question_count);
  elapsed:=extract(epoch from (least(stamp,coalesce(b.ended_at,stamp))-b.starts_at));
  IF elapsed>=0 THEN
   current_round:=least(b.question_count-1,floor(elapsed/(b.timer+5))::integer);
   closed:=least(b.question_count,floor(elapsed/(b.timer+5))::integer+
      CASE WHEN mod(elapsed,(b.timer+5)::numeric)>=b.timer THEN 1 ELSE 0 END);
  END IF;
 END IF;
 IF b.status='active' AND stamp>=final_at THEN
  a_score:=lockdin_private.battle_score(b.id,b.host,b.question_count);
  b_score:=lockdin_private.battle_score(b.id,b.guest,b.question_count);
  UPDATE public.ranked_battles SET status='completed',ended_at=final_at,host_score=a_score,guest_score=b_score,
   winner=CASE WHEN a_score>b_score THEN b.host WHEN b_score>a_score THEN b.guest END WHERE id=b.id RETURNING * INTO b;
  INSERT INTO public.app_inbox_events(student_id,kind,reference) VALUES(b.host,'battle_result',b.id),(b.guest,'battle_result',b.id) ON CONFLICT DO NOTHING;
 END IF;
 IF b.status IN ('waiting','active') AND NOT lockdin_private.battle_paid(p_student) THEN
  RAISE EXCEPTION 'An active subscription is required' USING ERRCODE='42501';
 END IF;
 IF b.status='active' AND (NOT lockdin_private.battle_paid(b.host) OR NOT lockdin_private.battle_paid(b.guest)) THEN
  UPDATE public.ranked_battles SET status='forfeited',ended_at=stamp,
   host_score=lockdin_private.battle_score(b.id,b.host,closed),guest_score=lockdin_private.battle_score(b.id,b.guest,closed),
   winner=CASE WHEN lockdin_private.battle_paid(b.host) THEN b.host WHEN lockdin_private.battle_paid(b.guest) THEN b.guest END
  WHERE id=b.id RETURNING * INTO b;
  INSERT INTO public.app_inbox_events(student_id,kind,reference) VALUES(b.host,'battle_result',b.id),(b.guest,'battle_result',b.id) ON CONFLICT DO NOTHING;
 END IF;
 rival:=CASE WHEN b.host=p_student THEN b.guest ELSE b.host END;
 IF p_action='invite' THEN
   IF b.host<>p_student OR b.visibility<>'private' OR b.status<>'waiting' OR b.guest IS NOT NULL THEN
     RAISE EXCEPTION 'Only the host can renew an unclaimed invitation' USING ERRCODE='42501';
   END IF;
   UPDATE public.ranked_battles SET invite_hash=p_values->>'invite_hash' WHERE id=b.id RETURNING * INTO b;
 ELSIF p_action='ready' AND b.status='waiting' THEN
   IF b.guest IS NULL OR NOT lockdin_private.battle_paid(b.host) OR NOT lockdin_private.battle_paid(b.guest) THEN
     RAISE EXCEPTION 'Both players must be eligible before starting' USING ERRCODE='23514';
   END IF;
   IF EXISTS(SELECT 1 FROM public.ranked_battle_questions q JOIN public.battle_bank k ON k.id=q.question_id
     WHERE q.battle_id=b.id AND (k.status<>'approved' OR NOT lockdin_private.battle_source_current(b.subject_id,k.chapter_id,q.snapshot->'source'))) THEN
     RAISE EXCEPTION 'The reviewed question set changed. Create another room' USING ERRCODE='23514';
   END IF;
   UPDATE public.ranked_battles SET host_ready=host_ready OR host=p_student,guest_ready=guest_ready OR guest=p_student
   WHERE id=b.id RETURNING * INTO b;
   IF b.host_ready AND b.guest_ready THEN
     UPDATE public.ranked_battles SET status='active',starts_at=clock_timestamp()+interval '3 seconds' WHERE id=b.id RETURNING * INTO b;
     INSERT INTO public.app_inbox_events(student_id,kind,reference) VALUES(b.host,'battle_ready',b.id),(b.guest,'battle_ready',b.id) ON CONFLICT DO NOTHING;
   END IF;
 ELSIF p_action='answer' THEN
   IF b.status<>'active' OR current_round IS NULL OR submitted IS DISTINCT FROM current_round OR closed>current_round
     OR NOT coalesce((p_values->>'choice')::integer BETWEEN 0 AND 3,false) THEN
     RETURN jsonb_build_object('rejected','The question is no longer accepting answers.');
   END IF;
   INSERT INTO public.ranked_battle_answers(battle_id,round,student_id,choice,submitted_at)
   VALUES(b.id,current_round,p_student,(p_values->>'choice')::integer,stamp)
   ON CONFLICT DO NOTHING;
 ELSIF p_action='forfeit' AND b.status IN ('active','waiting') THEN
   UPDATE public.ranked_battles SET status=CASE WHEN b.starts_at IS NULL THEN 'expired' ELSE 'forfeited' END,
   ended_at=stamp,winner=CASE WHEN b.starts_at IS NOT NULL THEN rival END,
   host_score=lockdin_private.battle_score(b.id,b.host,closed),guest_score=lockdin_private.battle_score(b.id,b.guest,closed)
   WHERE id=b.id RETURNING * INTO b;
   IF b.status='forfeited' THEN
    INSERT INTO public.app_inbox_events(student_id,kind,reference) VALUES(b.host,'battle_result',b.id),(b.guest,'battle_result',b.id) ON CONFLICT DO NOTHING;
   END IF;
 ELSIF p_action='report' THEN
   IF b.status NOT IN ('completed','forfeited') OR submitted IS NULL OR submitted<0 OR submitted>=closed THEN
     RAISE EXCEPTION 'Choose a revealed result to report' USING ERRCODE='22023';
   END IF;
   INSERT INTO public.ranked_battle_reports(battle_id,round,student_id,reason) VALUES(b.id,submitted,p_student,p_values->>'reason')
   ON CONFLICT DO NOTHING;
 END IF;
 IF b.status='active' AND current_round IS NOT NULL THEN
  SELECT (snapshot-ARRAY['correct','explanation','source','chapter'])||
    CASE WHEN current_round<closed THEN jsonb_build_object('correct',snapshot->'correct','explanation',snapshot->'explanation')
      ELSE '{}'::jsonb END INTO question
  FROM public.ranked_battle_questions WHERE battle_id=b.id AND round=current_round;
 END IF;
 IF b.status IN ('completed','forfeited') THEN
  SELECT coalesce(jsonb_agg((q.snapshot-ARRAY['source','chapter'])||jsonb_build_object('round',q.round,
    'choice',a.choice,'reported',r.student_id IS NOT NULL,'source',CASE WHEN
    lockdin_private.battle_paid(p_student) AND lockdin_private.battle_source_current(b.subject_id,(q.snapshot->>'chapter')::uuid,q.snapshot->'source')
    THEN q.snapshot->'source' END) ORDER BY q.round),'[]') INTO result
  FROM public.ranked_battle_questions q LEFT JOIN public.ranked_battle_answers a ON a.battle_id=q.battle_id AND a.round=q.round AND a.student_id=p_student
  LEFT JOIN public.ranked_battle_reports r ON r.battle_id=q.battle_id AND r.round=q.round AND r.student_id=p_student
  WHERE q.battle_id=b.id AND q.round<closed;
 END IF;
 RETURN (to_jsonb(b)-'invite_hash'-'request_id')||jsonb_build_object('serverNow',stamp,'round',current_round,
   'question',question,'results',result,'mine',b.host=p_student,
   'subject',(SELECT name FROM public.subjects WHERE id=b.subject_id),
   'opponent',(SELECT coalesce(nullif(nickname,''),'Student') FROM public.profiles WHERE id=rival),
   'choice',(SELECT choice FROM public.ranked_battle_answers WHERE battle_id=b.id AND round=current_round AND student_id=p_student),
   'deadline',CASE WHEN current_round IS NOT NULL THEN b.starts_at+make_interval(secs=>current_round*(b.timer+5)+b.timer) END,
   'revealsUntil',CASE WHEN current_round IS NOT NULL THEN b.starts_at+make_interval(secs=>(current_round+1)*(b.timer+5)) END,
   'host_score',coalesce(b.host_score,lockdin_private.battle_score(b.id,b.host,closed)),
   'guest_score',coalesce(b.guest_score,lockdin_private.battle_score(b.id,b.guest,closed)));
END $$;

CREATE FUNCTION public.battle_list(p_student uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 WITH list AS (
 SELECT b.id,b.host,b.guest,b.created_at,b.expires_at,b.visibility,b.status,b.question_count,b.timer,b.difficulty,
   b.host_score,b.guest_score,b.winner,b.ended_at,b.starts_at,s.name AS subject,
   coalesce(nullif(p.nickname,''),'Student') AS creator,
   (p_student IN (b.host,b.guest)) AS mine
 FROM public.ranked_battles b JOIN public.subjects s ON s.id=b.subject_id JOIN public.profiles p ON p.id=b.host
 ), lobby AS (
 SELECT id,created_at,subject,creator,difficulty,question_count,timer,
 CASE WHEN status='waiting' AND guest IS NOT NULL THEN 'full' ELSE status END AS status
 FROM list WHERE visibility='public' AND lockdin_private.battle_paid(p_student)
 AND ((status='waiting' AND expires_at>now() AND lockdin_private.battle_paid(host))
 OR (status='active' AND starts_at+make_interval(secs=>(timer+5)*question_count)>now())
 OR (status IN ('completed','forfeited') AND ended_at>now()-interval '30 minutes'))
 ORDER BY created_at DESC LIMIT 50
 ), history AS (
 SELECT id,created_at,subject,visibility,difficulty,status,question_count,timer,
 CASE WHEN host=p_student THEN host_score ELSE guest_score END AS score,
 CASE WHEN winner IS NULL THEN null ELSE winner=p_student END AS won
 FROM list WHERE mine AND ((status='waiting' AND expires_at>now()) OR status IN ('active','completed','forfeited'))
 ORDER BY created_at DESC LIMIT 50
 )
 SELECT jsonb_build_object('lobby',coalesce((SELECT jsonb_agg(to_jsonb(lobby) ORDER BY created_at DESC) FROM lobby),'[]'),
 'history',coalesce((SELECT jsonb_agg(to_jsonb(history) ORDER BY created_at DESC) FROM history),'[]'))
$$;

CREATE FUNCTION public.battle_bank_available(p_subject uuid,p_chapter uuid,p_topic uuid,p_difficulty text)
RETURNS integer LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT count(*)::integer FROM public.battle_bank WHERE subject_id=p_subject
 AND (p_chapter IS NULL OR chapter_id=p_chapter) AND (p_topic IS NULL OR topic_id=p_topic)
 AND difficulty=p_difficulty AND status='approved' AND lockdin_private.battle_source_current(subject_id,chapter_id,source)
$$;

CREATE FUNCTION public.battle_claim_generation(p_scope text) RETURNS uuid
LANGUAGE sql SET search_path='' AS $$
 INSERT INTO public.battle_generation(scope,expires_at) VALUES(p_scope,now()+interval '3 minutes')
 ON CONFLICT(scope) DO UPDATE SET lease=gen_random_uuid(),expires_at=EXCLUDED.expires_at,status='generating'
 WHERE battle_generation.expires_at<=now() RETURNING lease
$$;

CREATE FUNCTION public.review_battle_question(p_id uuid,p_action text,p_actor text)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 UPDATE public.battle_bank SET status=CASE WHEN p_action='approve' THEN 'approved' ELSE 'retired' END,
  reviewed_by=p_actor,reviewed_at=clock_timestamp()
 WHERE id=p_id AND ((p_action='approve' AND status='draft' AND
   lockdin_private.battle_source_current(subject_id,chapter_id,source) AND
   (topic_id IS NULL OR EXISTS(SELECT 1 FROM public.topics WHERE id=battle_bank.topic_id AND unit_id=battle_bank.chapter_id AND status='published')))
   OR (p_action='retire' AND status IN ('draft','approved')));
 RETURN FOUND;
END $$;
CREATE FUNCTION public.close_due_battles() RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE b public.ranked_battles;
DECLARE t timestamptz;
DECLARE host_points integer;
DECLARE guest_points integer;
DECLARE total integer:=0;
BEGIN
 UPDATE public.ranked_battles SET status='expired',ended_at=clock_timestamp() WHERE status='waiting' AND expires_at<=clock_timestamp();
 FOR b IN SELECT * FROM public.ranked_battles
   WHERE status='active' AND starts_at+make_interval(secs=>(timer+5)*question_count)<=clock_timestamp()
   ORDER BY starts_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
   t:=b.starts_at+make_interval(secs=>(b.timer+5)*b.question_count);
   host_points:=lockdin_private.battle_score(b.id,b.host,b.question_count);
   guest_points:=lockdin_private.battle_score(b.id,b.guest,b.question_count);
   UPDATE public.ranked_battles SET status='completed',ended_at=t,host_score=host_points,guest_score=guest_points,
    winner=CASE WHEN host_points>guest_points THEN b.host WHEN guest_points>host_points THEN b.guest END WHERE id=b.id;
   INSERT INTO public.app_inbox_events(student_id,kind,reference) VALUES(b.host,'battle_result',b.id),(b.guest,'battle_result',b.id)
    ON CONFLICT DO NOTHING;
   total:=total+1;
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.review_battle_question(uuid,text,text),public.close_due_battles() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.review_battle_question(uuid,text,text),public.close_due_battles() TO service_role;
DO $$ BEGIN
 IF to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL THEN
   PERFORM cron.schedule('lockdin-battle-close','* * * * *','SELECT public.close_due_battles()');
 END IF;
END $$;

REVOKE ALL ON FUNCTION lockdin_private.battle_paid(uuid),lockdin_private.battle_receive(text),lockdin_private.battle_signal(),
 lockdin_private.battle_source_current(uuid,uuid,jsonb),lockdin_private.battle_score(uuid,uuid,integer),
 public.battle_create(uuid,uuid,jsonb,text),public.battle_action(uuid,text,uuid,jsonb),public.battle_list(uuid),
 public.battle_bank_available(uuid,uuid,uuid,text),public.battle_claim_generation(text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.battle_receive(text) TO authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.battle_paid(uuid),lockdin_private.battle_source_current(uuid,uuid,jsonb),
 lockdin_private.battle_score(uuid,uuid,integer),public.battle_create(uuid,uuid,jsonb,text),public.battle_action(uuid,text,uuid,jsonb),
 public.battle_list(uuid),public.battle_bank_available(uuid,uuid,uuid,text),public.battle_claim_generation(text) TO service_role;
