-- Legacy bank questions keep their foreign keys. Generated questions use only the immutable match snapshot.
ALTER TABLE public.ranked_battle_questions ALTER COLUMN question_id DROP NOT NULL;
ALTER TABLE public.ranked_battles ADD COLUMN invite_nonce uuid;

CREATE FUNCTION public.battle_save_generated(
  p_student uuid, p_request uuid, p_lease uuid, p_config jsonb,
  p_questions jsonb, p_invite_hash text, p_invite_nonce uuid
)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  lease_scope text := 'room:' || p_student::text || ':' || p_request::text;
  match_id uuid;
  subject uuid := (p_config->>'subject')::uuid;
  chapter uuid := (p_config->>'chapter')::uuid;
  total integer := (p_config->>'count')::integer;
BEGIN
  IF NOT lockdin_private.battle_paid(p_student) THEN
    RAISE EXCEPTION 'An active subscription is required' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.battle_generation
  WHERE scope=lease_scope AND lease=p_lease AND expires_at>clock_timestamp()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This preparation attempt expired. Try again.' USING ERRCODE='22023';
  END IF;

  IF total IS NULL OR total NOT IN (5,10,15) OR jsonb_typeof(p_questions) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_questions) IS DISTINCT FROM total THEN
    RAISE EXCEPTION 'The generated question set is incomplete. Try again.' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
    SELECT FROM jsonb_array_elements(p_questions) AS q
    WHERE (chapter IS NOT NULL AND (q->>'chapter')::uuid IS DISTINCT FROM chapter)
      OR NOT lockdin_private.battle_source_current(subject,(q->>'chapter')::uuid,q->'source')
  ) THEN
    RAISE EXCEPTION 'The course material changed while questions were being prepared. Try again.' USING ERRCODE='22023';
  END IF;

  INSERT INTO public.ranked_battles
    (host,request_id,subject_id,chapter_id,difficulty,question_count,timer,visibility,invite_hash,invite_nonce)
  VALUES
    (p_student,p_request,subject,chapter,p_config->>'difficulty',total,
     (p_config->>'timer')::integer,p_config->>'visibility',p_invite_hash,p_invite_nonce)
  RETURNING id INTO match_id;
  INSERT INTO public.ranked_battle_questions(battle_id,round,snapshot)
  SELECT match_id,(position-1)::integer,question
  FROM jsonb_array_elements(p_questions) WITH ORDINALITY AS items(question,position);
  RETURN match_id;
END $$;

REVOKE ALL ON FUNCTION public.battle_save_generated(uuid,uuid,uuid,jsonb,jsonb,text,uuid)
FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.battle_save_generated(uuid,uuid,uuid,jsonb,jsonb,text,uuid)
TO service_role;

CREATE OR REPLACE FUNCTION public.battle_action(p_student uuid,p_action text,p_room uuid DEFAULT null,p_values jsonb DEFAULT '{}')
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
   UPDATE public.ranked_battles SET invite_hash=p_values->>'invite_hash',invite_nonce=(p_values->>'invite_nonce')::uuid WHERE id=b.id RETURNING * INTO b;
 ELSIF p_action='ready' AND b.status='waiting' THEN
   IF b.guest IS NULL OR NOT lockdin_private.battle_paid(b.host) OR NOT lockdin_private.battle_paid(b.guest) THEN
     RAISE EXCEPTION 'Both players must be eligible before starting' USING ERRCODE='23514';
   END IF;
   IF EXISTS(SELECT 1 FROM public.ranked_battle_questions q LEFT JOIN public.battle_bank k ON k.id=q.question_id
     WHERE q.battle_id=b.id AND ((q.question_id IS NOT NULL AND k.status IS DISTINCT FROM 'approved') OR NOT lockdin_private.battle_source_current(b.subject_id,(q.snapshot->>'chapter')::uuid,q.snapshot->'source'))) THEN
     RAISE EXCEPTION 'The course material for this battle changed. Create another room.' USING ERRCODE='23514';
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
 RETURN (to_jsonb(b)-'invite_hash'-'invite_nonce'-'request_id')||jsonb_build_object('serverNow',stamp,'round',current_round,
   'question',question,'results',result,'mine',b.host=p_student,
   'subject',(SELECT name FROM public.subjects WHERE id=b.subject_id),
   'opponent',(SELECT coalesce(nullif(nickname,''),'Student') FROM public.profiles WHERE id=rival),
   'choice',(SELECT choice FROM public.ranked_battle_answers WHERE battle_id=b.id AND round=current_round AND student_id=p_student),
   'deadline',CASE WHEN current_round IS NOT NULL THEN b.starts_at+make_interval(secs=>current_round*(b.timer+5)+b.timer) END,
   'revealsUntil',CASE WHEN current_round IS NOT NULL THEN b.starts_at+make_interval(secs=>(current_round+1)*(b.timer+5)) END,
   'host_score',coalesce(b.host_score,lockdin_private.battle_score(b.id,b.host,closed)),
   'guest_score',coalesce(b.guest_score,lockdin_private.battle_score(b.id,b.guest,closed)));
END $$;
