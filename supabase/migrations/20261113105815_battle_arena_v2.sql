ALTER TABLE public.ranked_battles
  ADD COLUMN arena_v2 boolean NOT NULL DEFAULT false,
  ADD COLUMN room_code text CHECK (room_code ~ '^[A-HJ-NP-Z2-9]{5}$'),
  ADD COLUMN preparation_error text,
  ADD COLUMN host_seen_at timestamptz,
  ADD COLUMN guest_seen_at timestamptz;
CREATE UNIQUE INDEX battle_open_code ON public.ranked_battles(room_code)
  WHERE room_code IS NOT NULL AND status='waiting' AND guest IS NULL;

ALTER TABLE public.ranked_battle_questions
  ADD COLUMN opens_at timestamptz,
  ADD COLUMN deadline_at timestamptz,
  ADD COLUMN closed_at timestamptz,
  ADD COLUMN reveal_until timestamptz;

CREATE TABLE public.battle_join_requests (
  battle_id uuid REFERENCES public.ranked_battles ON DELETE CASCADE,
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (battle_id, student_id)
);
ALTER TABLE public.battle_join_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.battle_join_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.battle_join_requests TO service_role;
CREATE TRIGGER battle_join_signal AFTER INSERT OR UPDATE ON public.battle_join_requests
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.battle_signal();

ALTER TABLE public.student_xp_awards DROP CONSTRAINT student_xp_awards_kind_check;
ALTER TABLE public.student_xp_awards ADD CONSTRAINT student_xp_awards_kind_check
  CHECK (kind IN ('doubt_asked','doubt_solved','quiz','battle'));
DROP INDEX public.student_xp_doubt_idx;
CREATE UNIQUE INDEX student_xp_doubt_idx ON public.student_xp_awards(kind,source_id)
  WHERE kind NOT IN ('quiz','battle');

CREATE FUNCTION public.battle_open_room(p_host uuid,p_request uuid,p_config jsonb,p_code text,p_hash text,p_nonce uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  room public.ranked_battles;
  subject uuid := (p_config->>'subject')::uuid;
  chapter uuid := (p_config->>'chapter')::uuid;
BEGIN
  IF NOT lockdin_private.battle_paid(p_host) THEN
    RAISE EXCEPTION 'An active subscription is required' USING ERRCODE='42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_host::text,2091));
  SELECT * INTO room FROM public.ranked_battles WHERE host=p_host AND request_id=p_request;
  IF FOUND THEN
    IF room.subject_id IS DISTINCT FROM subject OR room.chapter_id IS DISTINCT FROM chapter
       OR room.difficulty IS DISTINCT FROM p_config->>'difficulty'
       OR room.timer IS DISTINCT FROM (p_config->>'timer')::integer
       OR room.question_count IS DISTINCT FROM (p_config->>'count')::integer
       OR room.visibility IS DISTINCT FROM p_config->>'visibility' THEN
      RAISE EXCEPTION 'Retry this battle with its original settings' USING ERRCODE='22023';
    END IF;
    RETURN room.id;
  END IF;
  IF NOT EXISTS (SELECT FROM public.subjects s JOIN public.units u ON u.subject_id=s.id
      WHERE s.id=subject AND s.status='published' AND u.status='published' AND (chapter IS NULL OR u.id=chapter)) THEN
    RAISE EXCEPTION 'Choose a published subject and chapter' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.ranked_battles(host,request_id,subject_id,chapter_id,difficulty,question_count,timer,
    visibility,invite_hash,invite_nonce,room_code,arena_v2,host_seen_at)
  VALUES(p_host,p_request,subject,chapter,p_config->>'difficulty',(p_config->>'count')::integer,
    (p_config->>'timer')::integer,p_config->>'visibility',p_hash,p_nonce,p_code,true,clock_timestamp())
  RETURNING * INTO room;
  RETURN room.id;
END $$;

CREATE FUNCTION lockdin_private.battle_player_name(p_student uuid,p_fallback text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce(
    (SELECT coalesce(
      CASE WHEN btrim(p.nickname) <> '' AND p.nickname NOT LIKE '%@%' THEN left(btrim(p.nickname),80) END,
      CASE WHEN btrim(p.full_name) <> '' AND p.full_name NOT LIKE '%@%'
        AND lower(btrim(p.full_name)) IS DISTINCT FROM lower(split_part(p.email,'@',1))
        THEN left(btrim(p.full_name),80) END,
      CASE WHEN btrim(u.raw_user_meta_data->>'given_name') <> ''
        AND (u.raw_user_meta_data->>'given_name') NOT LIKE '%@%'
        THEN left(btrim(u.raw_user_meta_data->>'given_name'),80) END
    ) FROM public.profiles p LEFT JOIN auth.users u ON u.id=p.id WHERE p.id=p_student),
    p_fallback);
$$;

CREATE FUNCTION lockdin_private.battle_award_xp() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.arena_v2 AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('completed','forfeited') THEN
    INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
    SELECT 'battle',NEW.id,student,points FROM (VALUES
      (NEW.host,coalesce(NEW.host_score,0)/5+CASE WHEN NEW.status='completed' AND NEW.winner=NEW.host THEN 50 ELSE 0 END),
      (NEW.guest,coalesce(NEW.guest_score,0)/5+CASE WHEN NEW.status='completed' AND NEW.winner=NEW.guest THEN 50 ELSE 0 END)
    ) AS awards(student,points)
    WHERE student IS NOT NULL AND points>0 ON CONFLICT (kind,source_id,student_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER battle_award_xp AFTER UPDATE OF status ON public.ranked_battles
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.battle_award_xp();

-- All callers hold the room row lock. Every missed deadline is based on its scheduled time.
CREATE FUNCTION lockdin_private.advance_battle(p_room uuid,p_now timestamptz)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  room public.ranked_battles;
  question public.ranked_battle_questions;
  host_points integer;
  guest_points integer;
BEGIN
  SELECT * INTO room FROM public.ranked_battles WHERE id=p_room FOR UPDATE;
  IF NOT FOUND OR NOT room.arena_v2 OR room.status<>'active' THEN RETURN; END IF;
  IF NOT lockdin_private.battle_paid(room.host) OR NOT lockdin_private.battle_paid(room.guest) THEN
    SELECT count(*) INTO host_points FROM public.ranked_battle_questions
      WHERE battle_id=p_room AND closed_at IS NOT NULL;
    UPDATE public.ranked_battles SET status='forfeited',ended_at=p_now,
      host_score=lockdin_private.battle_score(p_room,room.host,host_points),
      guest_score=lockdin_private.battle_score(p_room,room.guest,host_points),
      winner=CASE WHEN lockdin_private.battle_paid(room.host) THEN room.host
        WHEN lockdin_private.battle_paid(room.guest) THEN room.guest END WHERE id=p_room;
    INSERT INTO public.app_inbox_events(student_id,kind,reference)
      VALUES(room.host,'battle_result',p_room),(room.guest,'battle_result',p_room) ON CONFLICT DO NOTHING;
    RETURN;
  END IF;
  FOR round_number IN 0..room.question_count-1 LOOP
    SELECT * INTO question FROM public.ranked_battle_questions WHERE battle_id=p_room AND round=round_number;
    IF question.opens_at IS NULL OR question.opens_at>p_now THEN RETURN; END IF;
    IF question.closed_at IS NULL THEN
      IF question.deadline_at>p_now THEN RETURN; END IF;
      question.closed_at := question.deadline_at;
      question.reveal_until := question.closed_at+interval '1.5 seconds';
      UPDATE public.ranked_battle_questions SET closed_at=question.closed_at,reveal_until=question.reveal_until
        WHERE battle_id=p_room AND round=question.round;
    END IF;
    IF question.reveal_until>p_now THEN RETURN; END IF;
    IF question.round+1<room.question_count THEN
      UPDATE public.ranked_battle_questions
        SET opens_at=question.reveal_until,deadline_at=question.reveal_until+make_interval(secs=>room.timer)
        WHERE battle_id=p_room AND round=question.round+1 AND opens_at IS NULL;
    ELSE
      host_points := lockdin_private.battle_score(p_room,room.host,room.question_count);
      guest_points := lockdin_private.battle_score(p_room,room.guest,room.question_count);
      UPDATE public.ranked_battles SET status='completed',ended_at=question.reveal_until,
        host_score=host_points,guest_score=guest_points,
        winner=CASE WHEN host_points>guest_points THEN room.host WHEN guest_points>host_points THEN room.guest END
        WHERE id=p_room;
      INSERT INTO public.app_inbox_events(student_id,kind,reference)
        VALUES(room.host,'battle_result',p_room),(room.guest,'battle_result',p_room) ON CONFLICT DO NOTHING;
    END IF;
  END LOOP;
END $$;

CREATE FUNCTION public.battle_prepare(p_room uuid,p_player uuid,p_retry boolean)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE room public.ranked_battles;
DECLARE token uuid;
BEGIN
  SELECT * INTO room FROM public.ranked_battles WHERE id=p_room AND arena_v2 FOR UPDATE;
  IF NOT FOUND OR (p_player IS DISTINCT FROM room.host AND p_player IS DISTINCT FROM room.guest) THEN
    RAISE EXCEPTION 'Battle not found' USING ERRCODE='P0002';
  END IF;
  IF room.preparation_error IS NOT NULL AND (NOT p_retry OR p_player IS DISTINCT FROM room.host) THEN RETURN NULL; END IF;
  IF room.status<>'waiting' OR room.expires_at<=clock_timestamp() OR NOT room.host_ready OR NOT room.guest_ready
     OR NOT lockdin_private.battle_paid(room.host) OR NOT lockdin_private.battle_paid(room.guest) THEN RETURN NULL; END IF;
  token := public.battle_claim_generation('arena:'||p_room::text);
  IF token IS NOT NULL THEN
    UPDATE public.ranked_battles SET preparation_error=NULL WHERE id=p_room;
  END IF;
  RETURN token;
END $$;

CREATE FUNCTION public.battle_finish_preparation(p_room uuid,p_lease uuid,p_questions jsonb,p_error text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE room public.ranked_battles;
DECLARE start_time timestamptz;
BEGIN
  SELECT * INTO room FROM public.ranked_battles WHERE id=p_room AND arena_v2 FOR UPDATE;
  IF NOT FOUND OR room.status<>'waiting' OR room.expires_at<=clock_timestamp() THEN RETURN false; END IF;
  PERFORM 1 FROM public.battle_generation WHERE scope='arena:'||p_room::text AND lease=p_lease
    AND expires_at>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_error IS NULL THEN
    IF NOT room.host_ready OR NOT room.guest_ready OR NOT lockdin_private.battle_paid(room.host)
      OR NOT lockdin_private.battle_paid(room.guest) THEN
      p_error := 'Both players need an active subscription to start.';
    ELSIF jsonb_typeof(p_questions) IS DISTINCT FROM 'array'
      OR jsonb_array_length(p_questions) IS DISTINCT FROM room.question_count THEN
      p_error := 'The question set was incomplete. Try again.';
    ELSIF EXISTS(SELECT FROM jsonb_array_elements(p_questions) q WHERE
      (room.chapter_id IS NOT NULL AND (q->>'chapter')::uuid IS DISTINCT FROM room.chapter_id)
      OR NOT lockdin_private.battle_source_current(room.subject_id,(q->>'chapter')::uuid,q->'source')) THEN
      p_error := 'The course material changed. Try again.';
    END IF;
  END IF;
  DELETE FROM public.battle_generation WHERE scope='arena:'||p_room::text AND lease=p_lease;
  IF p_error IS NOT NULL THEN
    UPDATE public.ranked_battles SET preparation_error=left(p_error,240) WHERE id=p_room;
    RETURN false;
  END IF;
  start_time := clock_timestamp()+interval '3 seconds';
  INSERT INTO public.ranked_battle_questions(battle_id,round,snapshot,opens_at,deadline_at)
    SELECT p_room,(position-1)::integer,question,
      CASE WHEN position=1 THEN start_time END,
      CASE WHEN position=1 THEN start_time+make_interval(secs=>room.timer) END
    FROM jsonb_array_elements(p_questions) WITH ORDINALITY AS items(question,position);
  UPDATE public.ranked_battles SET starts_at=start_time,status='active',preparation_error=NULL WHERE id=p_room;
  INSERT INTO public.app_inbox_events(student_id,kind,reference)
    VALUES(room.host,'battle_ready',p_room),(room.guest,'battle_ready',p_room) ON CONFLICT DO NOTHING;
  RETURN true;
END $$;

CREATE FUNCTION public.battle_request_seat(p_student uuid,p_code text,p_existing_room uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE room public.ranked_battles;
DECLARE decision text;
BEGIN
  IF NOT lockdin_private.battle_paid(p_student) THEN
    RAISE EXCEPTION 'An active subscription is required' USING ERRCODE='42501';
  END IF;
  IF p_existing_room IS NOT NULL THEN
    SELECT b.* INTO room FROM public.ranked_battles b JOIN public.battle_join_requests j ON j.battle_id=b.id
      WHERE b.id=p_existing_room AND j.student_id=p_student;
  ELSE
    SELECT * INTO room FROM public.ranked_battles
      WHERE room_code=p_code AND status='waiting' AND guest IS NULL AND expires_at>clock_timestamp()
      FOR UPDATE;
  END IF;
  IF NOT FOUND OR NOT lockdin_private.battle_paid(room.host) THEN
    RAISE EXCEPTION 'Room code is unavailable or expired' USING ERRCODE='P0002';
  END IF;
  IF room.host=p_student OR room.guest=p_student THEN
    RETURN jsonb_build_object('id',room.id,'status','joined');
  END IF;
  IF room.status<>'waiting' OR room.guest IS NOT NULL OR room.expires_at<=clock_timestamp() THEN
    RETURN jsonb_build_object('id',room.id,'status','closed');
  END IF;
  IF p_existing_room IS NULL THEN
    INSERT INTO public.battle_join_requests(battle_id,student_id) VALUES(room.id,p_student) ON CONFLICT DO NOTHING;
  END IF;
  SELECT status INTO decision FROM public.battle_join_requests WHERE battle_id=room.id AND student_id=p_student;
  RETURN jsonb_build_object('id',room.id,'status',decision);
END $$;

ALTER FUNCTION public.battle_action(uuid,text,uuid,jsonb) RENAME TO battle_legacy_action;

CREATE FUNCTION public.battle_action(p_student uuid,p_action text,p_room uuid DEFAULT NULL,p_values jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  room public.ranked_battles;
  question public.ranked_battle_questions;
  stamp timestamptz;
  closed integer;
  own_choice integer;
  rival uuid;
  candidate uuid;
  preparing boolean;
  public_question jsonb;
  results jsonb;
  pending jsonb;
BEGIN
  IF p_action='join' AND p_room IS NULL THEN
    SELECT id INTO p_room FROM public.ranked_battles
      WHERE invite_hash=p_values->>'invite_hash' AND expires_at>clock_timestamp();
  END IF;
  SELECT * INTO room FROM public.ranked_battles WHERE id=p_room FOR UPDATE;
  IF NOT FOUND OR NOT room.arena_v2 THEN
    RETURN public.battle_legacy_action(p_student,p_action,p_room,p_values);
  END IF;
  IF NOT EXISTS(SELECT FROM public.profiles WHERE id=p_student AND status='approved') THEN
    RAISE EXCEPTION 'Student access required' USING ERRCODE='42501';
  END IF;
  IF p_student IS DISTINCT FROM room.host AND p_student IS DISTINCT FROM room.guest AND
    (p_action<>'join' OR (room.visibility='private' AND room.invite_hash IS DISTINCT FROM p_values->>'invite_hash')) THEN
    RAISE EXCEPTION 'Battle not found' USING ERRCODE='P0002';
  END IF;

  stamp := clock_timestamp();
  IF room.status='waiting' AND room.expires_at<=stamp THEN
    UPDATE public.ranked_battles SET status='expired',ended_at=stamp,room_code=NULL WHERE id=p_room RETURNING * INTO room;
  END IF;
  IF room.status='active' THEN
    PERFORM lockdin_private.advance_battle(p_room,stamp);
    SELECT * INTO room FROM public.ranked_battles WHERE id=p_room;
  END IF;
  SELECT count(*) INTO closed FROM public.ranked_battle_questions WHERE battle_id=p_room AND closed_at IS NOT NULL;
  IF room.status='active' AND p_action='forfeit' THEN
    UPDATE public.ranked_battles SET status='forfeited',ended_at=stamp,
      host_score=lockdin_private.battle_score(p_room,room.host,closed),
      guest_score=lockdin_private.battle_score(p_room,room.guest,closed),
      winner=CASE WHEN p_student=room.host THEN room.guest ELSE room.host END
    WHERE id=p_room RETURNING * INTO room;
    INSERT INTO public.app_inbox_events(student_id,kind,reference)
      VALUES(room.host,'battle_result',p_room),(room.guest,'battle_result',p_room) ON CONFLICT DO NOTHING;
  END IF;
  IF (p_action IN ('join','answer') OR room.status IN ('active','waiting')) AND NOT lockdin_private.battle_paid(p_student) THEN
    -- Return a rejection after committing any access-related forfeit.
    RETURN jsonb_build_object('rejected','An active subscription is required','statusCode',403);
  END IF;

  IF p_action='join' AND p_student IS DISTINCT FROM room.host AND p_student IS DISTINCT FROM room.guest THEN
    candidate := p_student;
  ELSIF p_action IN ('approve','decline') THEN
    IF room.host<>p_student OR room.status<>'waiting' OR room.guest IS NOT NULL THEN
      RAISE EXCEPTION 'Only the host can decide an open request' USING ERRCODE='42501';
    END IF;
    SELECT student_id INTO candidate FROM public.battle_join_requests
      WHERE battle_id=p_room AND student_id=(p_values->>'student')::uuid AND status='pending';
    IF NOT FOUND THEN RAISE EXCEPTION 'Join request not found' USING ERRCODE='P0002'; END IF;
    IF p_action='decline' THEN
      UPDATE public.battle_join_requests SET status='declined' WHERE battle_id=p_room AND student_id=candidate;
      candidate := NULL;
    END IF;
  END IF;
  IF candidate IS NOT NULL THEN
    IF room.status<>'waiting' OR room.guest IS NOT NULL OR NOT lockdin_private.battle_paid(room.host)
      OR NOT lockdin_private.battle_paid(candidate) THEN
      RETURN jsonb_build_object('rejected','This battle is no longer accepting that player');
    END IF;
    UPDATE public.ranked_battles SET guest=candidate,guest_seen_at=stamp,room_code=NULL
      WHERE id=p_room RETURNING * INTO room;
    INSERT INTO public.app_inbox_events(student_id,kind,reference) VALUES(room.host,'battle_join',p_room) ON CONFLICT DO NOTHING;
  END IF;

  IF p_action='ready' AND room.status='waiting' THEN
    IF room.guest IS NULL OR NOT lockdin_private.battle_paid(room.host) OR NOT lockdin_private.battle_paid(room.guest) THEN
      RETURN jsonb_build_object('rejected','Both players need an active subscription to start.');
    END IF;
    UPDATE public.ranked_battles SET host_ready=room.host_ready OR p_student=room.host,
      guest_ready=room.guest_ready OR p_student=room.guest WHERE id=p_room RETURNING * INTO room;
  ELSIF p_action='invite' THEN
    IF room.host<>p_student OR room.visibility<>'private' OR room.status<>'waiting' OR room.guest IS NOT NULL THEN
      RAISE EXCEPTION 'Only the host can renew an unclaimed invitation' USING ERRCODE='42501';
    END IF;
    UPDATE public.ranked_battles SET invite_hash=p_values->>'invite_hash',invite_nonce=(p_values->>'invite_nonce')::uuid
      WHERE id=p_room RETURNING * INTO room;
  ELSIF p_action='forfeit' AND room.status='waiting' THEN
    UPDATE public.ranked_battles SET status='expired',ended_at=stamp,room_code=NULL WHERE id=p_room RETURNING * INTO room;
  ELSIF p_action='report' THEN
    IF room.status NOT IN ('completed','forfeited') OR NOT EXISTS(SELECT FROM public.ranked_battle_questions
      WHERE battle_id=p_room AND round=(p_values->>'round')::integer AND closed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'Choose a revealed result to report' USING ERRCODE='22023';
    END IF;
    INSERT INTO public.ranked_battle_reports(battle_id,round,student_id,reason)
      VALUES(p_room,(p_values->>'round')::integer,p_student,p_values->>'reason') ON CONFLICT DO NOTHING;
  END IF;

  IF room.status='active' THEN
    SELECT * INTO question FROM public.ranked_battle_questions
      WHERE battle_id=p_room AND opens_at<=stamp AND (reveal_until IS NULL OR reveal_until>stamp)
      ORDER BY round DESC LIMIT 1;
  END IF;
  IF p_action='answer' THEN
    IF question.round IS NULL OR question.round IS DISTINCT FROM (p_values->>'round')::integer
      OR NOT coalesce((p_values->>'choice')::integer BETWEEN 0 AND 3,false)
      OR (question.closed_at IS NOT NULL AND NOT EXISTS(SELECT FROM public.ranked_battle_answers
        WHERE battle_id=p_room AND round=question.round AND student_id=p_student)) THEN
      RETURN jsonb_build_object('rejected','The question is no longer accepting answers.');
    END IF;
    IF question.closed_at IS NULL THEN
      INSERT INTO public.ranked_battle_answers(battle_id,round,student_id,choice,submitted_at)
        VALUES(p_room,question.round,p_student,(p_values->>'choice')::integer,stamp) ON CONFLICT DO NOTHING;
      IF (SELECT count(*) FROM public.ranked_battle_answers WHERE battle_id=p_room AND round=question.round)=2 THEN
        UPDATE public.ranked_battle_questions SET closed_at=stamp,reveal_until=stamp+interval '1.5 seconds'
          WHERE battle_id=p_room AND round=question.round AND closed_at IS NULL RETURNING * INTO question;
        closed := closed+1;
      END IF;
    END IF;
  END IF;

  IF room.status IN ('waiting','active') THEN
    IF p_student=room.host AND coalesce(room.host_seen_at,'-infinity')<=stamp-interval '5 seconds' THEN
      UPDATE public.ranked_battles SET host_seen_at=stamp WHERE id=p_room RETURNING * INTO room;
    ELSIF p_student=room.guest AND coalesce(room.guest_seen_at,'-infinity')<=stamp-interval '5 seconds' THEN
      UPDATE public.ranked_battles SET guest_seen_at=stamp WHERE id=p_room RETURNING * INTO room;
    END IF;
  END IF;
  rival := CASE WHEN p_student=room.host THEN room.guest ELSE room.host END;
  SELECT choice INTO own_choice FROM public.ranked_battle_answers
    WHERE battle_id=p_room AND round=question.round AND student_id=p_student;
  IF question.round IS NOT NULL THEN
    public_question := (question.snapshot-ARRAY['correct','explanation','source','chapter']) ||
      CASE WHEN question.closed_at IS NOT NULL THEN jsonb_build_object('correct',question.snapshot->'correct',
        'explanation',question.snapshot->'explanation') ELSE '{}'::jsonb END;
  END IF;
  IF room.status IN ('completed','forfeited') THEN
    SELECT coalesce(jsonb_agg((q.snapshot-ARRAY['source','chapter'])||jsonb_build_object(
      'round',q.round,'choice',a.choice,'reported',r.student_id IS NOT NULL,
      'source',CASE WHEN lockdin_private.battle_paid(p_student) AND
        lockdin_private.battle_source_current(room.subject_id,(q.snapshot->>'chapter')::uuid,q.snapshot->'source')
        THEN q.snapshot->'source' END) ORDER BY q.round),'[]') INTO results
    FROM public.ranked_battle_questions q
    LEFT JOIN public.ranked_battle_answers a ON a.battle_id=q.battle_id AND a.round=q.round AND a.student_id=p_student
    LEFT JOIN public.ranked_battle_reports r ON r.battle_id=q.battle_id AND r.round=q.round AND r.student_id=p_student
    WHERE q.battle_id=p_room AND q.closed_at IS NOT NULL;
  END IF;
  IF p_student=room.host AND room.status='waiting' AND room.guest IS NULL THEN
    SELECT jsonb_agg(jsonb_build_object('id',student_id,'name',lockdin_private.battle_player_name(student_id,'Player'))
      ORDER BY created_at) INTO pending FROM (SELECT student_id,created_at FROM public.battle_join_requests
      WHERE battle_id=p_room AND status='pending' ORDER BY created_at LIMIT 30) j;
  END IF;
  SELECT EXISTS(SELECT FROM public.battle_generation WHERE scope='arena:'||p_room::text AND expires_at>stamp)
    INTO preparing;
  RETURN (to_jsonb(room)-ARRAY['invite_hash','invite_nonce','request_id','room_code','host_seen_at','guest_seen_at'])
    || jsonb_build_object(
    'serverNow',stamp,'round',question.round,'question',public_question,'results',results,'mine',room.host=p_student,
    'subject',(SELECT name FROM public.subjects WHERE id=room.subject_id),
    'chapter',(SELECT name FROM public.units WHERE id=room.chapter_id),
    'hostName',lockdin_private.battle_player_name(room.host,'Player 1'),
    'guestName',CASE WHEN room.guest IS NOT NULL THEN lockdin_private.battle_player_name(room.guest,'Player 2') END,
    'opponent',CASE WHEN rival IS NOT NULL THEN lockdin_private.battle_player_name(rival,'Opponent') END,
    'opponentConnected',coalesce((CASE WHEN room.host=p_student THEN room.guest_seen_at ELSE room.host_seen_at END)
      >stamp-interval '15 seconds',false),
    'opponentLocked',EXISTS(SELECT FROM public.ranked_battle_answers
      WHERE battle_id=p_room AND round=question.round AND student_id=rival),
    'preparing',preparing,'roomCode',CASE WHEN p_student=room.host AND room.status='waiting' AND room.guest IS NULL THEN room.room_code END,
    'joinRequests',coalesce(pending,'[]'),'choice',own_choice,'deadline',question.deadline_at,'revealsUntil',question.reveal_until,
    'xpEarned',coalesce((SELECT points FROM public.student_xp_awards
      WHERE kind='battle' AND source_id=p_room AND student_id=p_student),0),
    'host_score',coalesce(room.host_score,lockdin_private.battle_score(p_room,room.host,closed)),
    'guest_score',coalesce(room.guest_score,lockdin_private.battle_score(p_room,room.guest,closed)));
END $$;

REVOKE ALL ON FUNCTION public.battle_open_room(uuid,uuid,jsonb,text,text,uuid),public.battle_prepare(uuid,uuid,boolean),
  public.battle_finish_preparation(uuid,uuid,jsonb,text),public.battle_request_seat(uuid,text,uuid),
  public.battle_action(uuid,text,uuid,jsonb),lockdin_private.advance_battle(uuid,timestamptz),
  lockdin_private.battle_player_name(uuid,text),lockdin_private.battle_award_xp() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.battle_open_room(uuid,uuid,jsonb,text,text,uuid),public.battle_prepare(uuid,uuid,boolean),
  public.battle_finish_preparation(uuid,uuid,jsonb,text),public.battle_request_seat(uuid,text,uuid),
  public.battle_action(uuid,text,uuid,jsonb),lockdin_private.advance_battle(uuid,timestamptz),
  lockdin_private.battle_player_name(uuid,text),lockdin_private.battle_award_xp() TO service_role;

CREATE OR REPLACE FUNCTION public.close_due_battles() RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE b public.ranked_battles;
DECLARE t timestamptz;
DECLARE host_points integer;
DECLARE guest_points integer;
DECLARE total integer:=0;
BEGIN
 UPDATE public.ranked_battles SET status='expired',ended_at=clock_timestamp(),room_code=NULL WHERE status='waiting' AND expires_at<=clock_timestamp();
 FOR b IN SELECT * FROM public.ranked_battles
   WHERE status='active' AND NOT arena_v2 AND starts_at+make_interval(secs=>(timer+5)*question_count)<=clock_timestamp()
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
 FOR b IN SELECT * FROM public.ranked_battles r WHERE status='active' AND arena_v2
   AND EXISTS (SELECT FROM public.ranked_battle_questions q WHERE q.battle_id=r.id
     AND coalesce(q.reveal_until,q.deadline_at)<=clock_timestamp()
     AND NOT EXISTS (SELECT FROM public.ranked_battle_questions n
       WHERE n.battle_id=q.battle_id AND n.round=q.round+1 AND n.opens_at IS NOT NULL))
   ORDER BY starts_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
   PERFORM lockdin_private.advance_battle(b.id,clock_timestamp());
   total:=total+1;
 END LOOP;
 RETURN total;
END $$;

CREATE OR REPLACE FUNCTION lockdin_private.sync_doubt_xp() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE solver uuid;
DECLARE day_start timestamptz;
BEGIN
  IF NEW.kind <> 'doubt' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' AND NEW.author_id IS NOT NULL AND NEW.status = 'published' THEN
    day_start := date_trunc('day', NEW.created_at AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.author_id::text || ':' ||
      (NEW.created_at AT TIME ZONE 'Asia/Kolkata')::date::text, 77314));
    IF (SELECT count(*) FROM public.student_xp_awards a JOIN public.community_posts p ON p.id=a.source_id
      WHERE a.kind='doubt_asked' AND a.student_id=NEW.author_id AND p.author_id=NEW.author_id
        AND p.created_at>=day_start AND p.created_at<day_start+interval '24 hours') < 3 THEN
      INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
      VALUES ('doubt_asked',NEW.id,NEW.author_id,20);
    END IF;
  END IF;
  IF NEW.deleted_at IS NOT NULL OR NEW.status <> 'published' THEN
    UPDATE public.student_xp_awards SET revoked_at=now()
      WHERE kind='doubt_asked' AND source_id=NEW.id AND revoked_at IS NULL;
  END IF;
  IF NEW.deleted_at IS NULL AND NEW.status='published' AND NEW.resolved AND NEW.author_id IS NOT NULL THEN
    SELECT author_id INTO solver FROM public.community_replies WHERE post_id=NEW.id AND id=NEW.accepted_id
      AND author_id<>NEW.author_id AND content IS NOT NULL;
  END IF;
  IF solver IS NULL THEN
    UPDATE public.student_xp_awards SET revoked_at=now()
      WHERE kind='doubt_solved' AND source_id=NEW.id AND revoked_at IS NULL;
  ELSE
    INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
      VALUES ('doubt_solved',NEW.id,solver,100)
      ON CONFLICT(kind,source_id) WHERE kind NOT IN ('quiz','battle') DO UPDATE SET student_id=excluded.student_id,revoked_at=NULL;
  END IF;
  RETURN NEW;
END $$;
