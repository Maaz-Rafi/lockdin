-- XP that follows effort: harder answers pay more, helping pays, and battles move XP between students.
-- 1v1: both put in 25, the winner takes 50. Group: at least 4 players, 25 each, the top 3 share the pot (top 2 with 3 or 4 in it).
-- Everybody keeps the XP they already have. Safe to run twice.

-- 1. Awards remember their day and how much of them came from right answers. Old rows keep an empty day.
ALTER TABLE public.student_xp_awards ADD COLUMN IF NOT EXISTS created_at timestamptz;
ALTER TABLE public.student_xp_awards ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.student_xp_awards ADD COLUMN IF NOT EXISTS answers integer NOT NULL DEFAULT 0;
-- Only a battle can cost XP.
ALTER TABLE public.student_xp_awards DROP CONSTRAINT IF EXISTS student_xp_awards_points_check;
ALTER TABLE public.student_xp_awards ADD CONSTRAINT student_xp_awards_points_check
  CHECK (points > 0 OR kind IN ('battle', 'group_battle'));
CREATE INDEX IF NOT EXISTS student_xp_day_idx ON public.student_xp_awards(student_id, created_at) WHERE created_at IS NOT NULL;

ALTER TABLE public.ranked_battles ADD COLUMN IF NOT EXISTS stake integer NOT NULL DEFAULT 0;
ALTER TABLE public.group_battle_participants ADD COLUMN IF NOT EXISTS stake integer NOT NULL DEFAULT 0;
ALTER TABLE public.group_battle_participants ADD COLUMN IF NOT EXISTS answer_xp integer NOT NULL DEFAULT 0;

-- 2. Totals never show less than zero.
CREATE OR REPLACE FUNCTION public.student_xp_total(p_student uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT greatest(0, coalesce(sum(points),0))::bigint FROM public.student_xp_awards WHERE student_id=p_student AND revoked_at IS NULL
$$;

CREATE OR REPLACE FUNCTION public.student_xp_leaderboard(p_student uuid)
RETURNS TABLE(rank bigint, nickname text, xp bigint, own boolean, avatar_seed text, avatar_key text, avatar_url text, avatar_status text)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH totals AS (
    SELECT p.id, public.student_display_name(p.full_name, p.nickname, p.email) AS nickname, sum(a.points) AS xp,
      md5(p.id::text) AS avatar_seed, p.avatar_key,
      CASE WHEN p.avatar_status = 'approved' THEN p.avatar_url ELSE NULL END AS avatar_url,
      coalesce(p.avatar_status, 'preset') AS avatar_status
    FROM public.profiles p
    JOIN public.student_xp_awards a ON a.student_id = p.id AND a.revoked_at IS NULL
    WHERE p.is_public AND p.role = 'student' AND p.status = 'approved'
    GROUP BY p.id
    HAVING sum(a.points) > 0
  ), ranked AS (
    SELECT rank() OVER (ORDER BY xp DESC) AS position, * FROM totals
  )
  SELECT position, nickname, xp, id = p_student, avatar_seed, avatar_key, avatar_url, avatar_status
  FROM ranked ORDER BY position, lower(nickname), id LIMIT 100
$$;

-- 3. The rules every award shares.
CREATE OR REPLACE FUNCTION lockdin_private.xp_day_start() RETURNS timestamptz
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
$$;

-- One change at a time per student, always in the same order, so two battles can never spend the same XP or block each other.
CREATE OR REPLACE FUNCTION lockdin_private.xp_lock(p_students uuid[]) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE student uuid;
BEGIN
  FOR student IN SELECT DISTINCT s FROM unnest(p_students) s WHERE s IS NOT NULL ORDER BY s LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(student::text, 60025));
  END LOOP;
END $$;

-- What is left of the 300 XP a day for right answers. Call it with the student locked.
CREATE OR REPLACE FUNCTION lockdin_private.answer_xp(p_student uuid, p_points integer) RETURNS integer
LANGUAGE sql VOLATILE SET search_path='' AS $$
  SELECT least(greatest(0, p_points), greatest(0, 300 - coalesce(sum(answers),0)))::integer
  FROM public.student_xp_awards
  WHERE student_id=p_student AND revoked_at IS NULL AND created_at >= lockdin_private.xp_day_start()
$$;

-- A student can put 25 in: they own it, and it cannot take them past 100 XP lost in one day.
CREATE OR REPLACE FUNCTION lockdin_private.can_stake(p_student uuid) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path='' AS $$
  SELECT public.student_xp_total(p_student) >= 25 AND 25 + coalesce((
    SELECT sum(greatest(0, answers - points)) FROM public.student_xp_awards
    WHERE student_id=p_student AND kind IN ('battle','group_battle') AND created_at >= lockdin_private.xp_day_start()), 0) <= 100
$$;

CREATE OR REPLACE FUNCTION lockdin_private.battle_answer_rate(p_difficulty text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT CASE p_difficulty WHEN 'easy' THEN 2 WHEN 'hard' THEN 6 ELSE 4 END
$$;

-- Right answers in Guide Home. The same question never pays twice.
CREATE OR REPLACE FUNCTION public.award_answer_xp(p_student uuid, p_source uuid, p_points integer) RETURNS integer
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE earned integer;
BEGIN
  PERFORM lockdin_private.xp_lock(ARRAY[p_student]);
  IF EXISTS (SELECT FROM public.student_xp_awards WHERE kind='mission' AND source_id=p_source AND student_id=p_student) THEN RETURN 0; END IF;
  earned := lockdin_private.answer_xp(p_student, p_points);
  IF earned > 0 THEN
    INSERT INTO public.student_xp_awards(kind,source_id,student_id,points,answers) VALUES ('mission',p_source,p_student,earned,earned);
  END IF;
  RETURN earned;
END $$;

-- 4. Quiz Arena: easy 5, medium 10, hard 15 for each right answer.
CREATE OR REPLACE FUNCTION public.score_quiz_arena(p_student uuid,p_request uuid,p_index integer,p_option integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE saved public.quiz_arena_requests;
DECLARE questions jsonb;
DECLARE total integer;
DECLARE score integer;
DECLARE full_pay integer;
DECLARE earned integer;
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
    RETURN jsonb_build_object('score',saved.completed_score,'total',total,'xp',coalesce((SELECT points FROM public.student_xp_awards
      WHERE kind='quiz' AND source_id=p_request AND student_id=p_student),0));
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(saved.submitted_answers)) <> total THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Answer every question before finishing.';
  END IF;
  SELECT count(*) INTO score FROM jsonb_array_elements(questions) WITH ORDINALITY q(question,position)
  WHERE (question->>'correctIndex')::integer=(saved.submitted_answers->>((position-1)::text))::integer;
  UPDATE public.quiz_arena_requests SET completed_at=now(),completed_score=score
    WHERE student_id=p_student AND request_id=p_request;
  PERFORM lockdin_private.xp_lock(ARRAY[p_student]);
  full_pay := score * CASE saved.selection->>'difficulty' WHEN 'easy' THEN 5 WHEN 'hard' THEN 15 ELSE 10 END;
  earned := lockdin_private.answer_xp(p_student, full_pay);
  IF earned>0 THEN
    INSERT INTO public.student_xp_awards(kind,source_id,student_id,points,answers)
      VALUES ('quiz',p_request,p_student,earned,earned);
  END IF;
  RETURN jsonb_build_object('score',score,'total',total,'xp',earned,'capped',earned<full_pay);
END $$;

-- 5. Doubts: asking pays 5 (3 a day), an accepted answer pays 60 (5 a day).
-- This also repairs "mark as solved", which failed because the old rule no longer matched its index.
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
      VALUES ('doubt_asked',NEW.id,NEW.author_id,5);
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
  -- Nobody but the accepted helper keeps XP for this doubt.
  UPDATE public.student_xp_awards SET revoked_at=now()
    WHERE kind='doubt_solved' AND source_id=NEW.id AND revoked_at IS NULL AND student_id IS DISTINCT FROM solver;
  IF solver IS NOT NULL THEN
    PERFORM lockdin_private.xp_lock(ARRAY[solver]);
    UPDATE public.student_xp_awards SET revoked_at=NULL WHERE kind='doubt_solved' AND source_id=NEW.id AND student_id=solver;
    IF NOT FOUND AND (SELECT count(*) FROM public.student_xp_awards WHERE kind='doubt_solved' AND student_id=solver
        AND revoked_at IS NULL AND created_at>=lockdin_private.xp_day_start()) < 5 THEN
      INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
        VALUES ('doubt_solved',NEW.id,solver,60)
        ON CONFLICT(kind,source_id) WHERE kind NOT IN ('quiz','battle','mission','group_battle')
        DO UPDATE SET student_id=excluded.student_id,points=excluded.points,created_at=now(),revoked_at=NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- 6. 1v1: both put 25 in when the fight starts, and it is settled the moment it ends.
CREATE OR REPLACE FUNCTION lockdin_private.battle_award_xp() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE student uuid;
DECLARE right_xp integer;
DECLARE prize integer;
BEGIN
  IF NOT NEW.arena_v2 OR OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.guest IS NULL THEN RETURN NEW; END IF;
  IF NEW.status='active' THEN
    PERFORM lockdin_private.xp_lock(ARRAY[NEW.host,NEW.guest]);
    IF public.student_xp_total(NEW.host)<25 OR public.student_xp_total(NEW.guest)<25 THEN
      RAISE EXCEPTION 'Both players need 25 XP for the pot.' USING ERRCODE='22023';
    END IF;
    -- After three pots a day between the same two, or 100 XP lost, they can still play, but for fun.
    IF lockdin_private.can_stake(NEW.host) AND lockdin_private.can_stake(NEW.guest) AND (SELECT count(*) FROM public.ranked_battles b
        WHERE b.stake>0 AND b.starts_at>=lockdin_private.xp_day_start() AND b.id<>NEW.id
          AND ((b.host=NEW.host AND b.guest=NEW.guest) OR (b.host=NEW.guest AND b.guest=NEW.host))) < 3 THEN
      NEW.stake := 25;
      INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
        VALUES ('battle',NEW.id,NEW.host,-25),('battle',NEW.id,NEW.guest,-25) ON CONFLICT (kind,source_id,student_id) DO NOTHING;
    END IF;
  ELSIF NEW.status IN ('completed','forfeited') THEN
    PERFORM lockdin_private.xp_lock(ARRAY[NEW.host,NEW.guest]);
    FOREACH student IN ARRAY ARRAY[NEW.host,NEW.guest] LOOP
      right_xp := lockdin_private.answer_xp(student, (CASE WHEN student=NEW.host THEN coalesce(NEW.host_score,0) ELSE coalesce(NEW.guest_score,0) END)/100
        * lockdin_private.battle_answer_rate(NEW.difficulty));
      prize := CASE WHEN NEW.winner IS NULL THEN NEW.stake WHEN NEW.winner=student THEN 2*NEW.stake ELSE 0 END;
      INSERT INTO public.student_xp_awards(kind,source_id,student_id,points,answers)
        SELECT 'battle',NEW.id,student,right_xp+prize-NEW.stake,right_xp WHERE NEW.stake>0 OR right_xp>0
        ON CONFLICT (kind,source_id,student_id) DO UPDATE SET points=excluded.points,answers=excluded.answers;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS battle_award_xp ON public.ranked_battles;
CREATE TRIGGER battle_award_xp BEFORE UPDATE OF status ON public.ranked_battles
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.battle_award_xp();

-- 7. Group: everyone who is really there when the bell rings puts 25 in.
CREATE OR REPLACE FUNCTION lockdin_private.group_battle_pot() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE players uuid[];
BEGIN
  IF NEW.status<>'active' OR OLD.status='active' THEN RETURN NEW; END IF;
  SELECT array_agg(user_id) INTO players FROM public.group_battle_participants WHERE room_id=NEW.id AND is_playing;
  IF coalesce(cardinality(players),0)<4 THEN
    RAISE EXCEPTION 'A group battle needs at least 4 players.' USING ERRCODE='22023';
  END IF;
  PERFORM lockdin_private.xp_lock(players);
  -- Somebody who closed the page before the start never loses XP for it.
  SELECT array_agg(user_id) INTO players FROM public.group_battle_participants
    WHERE room_id=NEW.id AND is_playing AND last_seen_at>clock_timestamp()-interval '2 minutes' AND lockdin_private.can_stake(user_id);
  IF coalesce(cardinality(players),0)<2 THEN RETURN NEW; END IF;
  UPDATE public.group_battle_participants SET stake=25 WHERE room_id=NEW.id AND user_id=ANY(players);
  INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
    SELECT 'group_battle',NEW.id,player,-25 FROM unnest(players) player ON CONFLICT (kind,source_id,student_id) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS group_battle_pot ON public.group_battle_rooms;
CREATE TRIGGER group_battle_pot BEFORE UPDATE OF status ON public.group_battle_rooms
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.group_battle_pot();

-- "I am still here" must not wake up every phone in the room.
DROP TRIGGER IF EXISTS trg_group_battle_participant_signal ON public.group_battle_participants;
CREATE TRIGGER trg_group_battle_participant_signal
  AFTER INSERT OR DELETE OR UPDATE OF score, correct_count, final_rank, stake, is_playing ON public.group_battle_participants
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.group_battle_child_signal();

-- The pot goes 60/30/10 to the top 3, or 70/30 to the top 2 when only 3 or 4 paid in. Players with no right answer win nothing,
-- a tie shares its places, and if nobody got anything right everyone gets their 25 back.
CREATE OR REPLACE FUNCTION public.finalize_group_battle(p_room_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_room public.group_battle_rooms;
  v_pot integer;
  v_paid_in integer;
  v_winners integer;
  v_split integer[];
  v_rate integer;
  v_count integer;
BEGIN
  SELECT * INTO v_room FROM public.group_battle_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('finalized', false, 'reason', 'not_found'); END IF;
  IF v_room.status = 'completed' THEN RETURN jsonb_build_object('finalized', true, 'alreadyCompleted', true); END IF;
  IF v_room.status <> 'active' THEN RETURN jsonb_build_object('finalized', false, 'reason', 'not_active'); END IF;

  PERFORM lockdin_private.xp_lock(ARRAY(SELECT user_id FROM public.group_battle_participants WHERE room_id=p_room_id AND is_playing));
  SELECT coalesce(sum(stake),0), count(*) FILTER (WHERE stake>0), count(*) FILTER (WHERE stake>0 AND correct_count>0)
    INTO v_pot, v_paid_in, v_winners FROM public.group_battle_participants WHERE room_id=p_room_id AND is_playing;
  v_winners := least(v_winners, CASE WHEN v_paid_in>=5 THEN 3 WHEN v_paid_in>=3 THEN 2 ELSE 1 END);
  v_split := CASE v_winners
    WHEN 3 THEN ARRAY[v_pot - v_pot*30/100 - v_pot*10/100, v_pot*30/100, v_pot*10/100]
    WHEN 2 THEN ARRAY[v_pot - v_pot*30/100, v_pot*30/100]
    WHEN 1 THEN ARRAY[v_pot] ELSE ARRAY[]::integer[] END;
  v_rate := lockdin_private.battle_answer_rate(v_room.difficulty);

  WITH ranked AS (
    SELECT user_id, RANK() OVER (ORDER BY score DESC, correct_count DESC) AS place
    FROM public.group_battle_participants WHERE room_id=p_room_id AND is_playing
  ), line AS (
    SELECT user_id, score, correct_count, row_number() OVER (ORDER BY score DESC, correct_count DESC, total_response_ms, user_id) AS spot
    FROM public.group_battle_participants WHERE room_id=p_room_id AND is_playing AND stake>0 AND correct_count>0
  ), shared AS (
    SELECT user_id, sum(coalesce(v_split[spot::integer],0)) OVER tied AS cut, count(*) OVER tied AS people,
      row_number() OVER (PARTITION BY score, correct_count ORDER BY spot) AS turn
    FROM line WINDOW tied AS (PARTITION BY score, correct_count)
  ), paid AS (
    SELECT p.user_id, r.place, lockdin_private.answer_xp(p.user_id, p.correct_count*v_rate) AS right_xp,
      CASE WHEN v_winners=0 THEN p.stake ELSE coalesce(s.cut/s.people + CASE WHEN s.turn<=s.cut%s.people THEN 1 ELSE 0 END,0) END::integer AS prize
    FROM public.group_battle_participants p JOIN ranked r USING (user_id) LEFT JOIN shared s USING (user_id)
    WHERE p.room_id=p_room_id
  )
  UPDATE public.group_battle_participants p
    SET final_rank=paid.place, answer_xp=paid.right_xp, xp_awarded=paid.right_xp+paid.prize-p.stake
    FROM paid WHERE p.room_id=p_room_id AND p.user_id=paid.user_id;

  INSERT INTO public.student_xp_awards(kind, source_id, student_id, points, answers)
    SELECT 'group_battle', p_room_id, user_id, xp_awarded, answer_xp FROM public.group_battle_participants
    WHERE room_id=p_room_id AND is_playing AND (stake>0 OR answer_xp>0)
    ON CONFLICT (kind, source_id, student_id) DO UPDATE SET points=excluded.points, answers=excluded.answers;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.group_battle_rooms
    SET status='completed', ended_at=coalesce(ended_at, clock_timestamp()), reveal_until=NULL WHERE id=p_room_id;
  RETURN jsonb_build_object('finalized', true, 'awardedCount', v_count, 'pot', v_pot);
END $$;

-- A room everybody walked out of is settled as it stood, so no XP stays locked in its pot.
CREATE OR REPLACE FUNCTION public.close_stale_group_battles() RETURNS integer
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE room uuid;
DECLARE total integer := 0;
BEGIN
  FOR room IN SELECT id FROM public.group_battle_rooms WHERE status='active'
      AND coalesce(reveal_until, round_deadline_at, started_at) < clock_timestamp()-interval '5 minutes' LIMIT 50 LOOP
    PERFORM public.finalize_group_battle(room);
    total := total+1;
  END LOOP;
  RETURN total;
END $$;
DO $$ BEGIN
  IF to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL THEN
    PERFORM cron.schedule('lockdin-group-battle-close','*/5 * * * *','SELECT public.close_stale_group_battles()');
  END IF;
END $$;

REVOKE ALL ON FUNCTION lockdin_private.xp_day_start(), lockdin_private.xp_lock(uuid[]), lockdin_private.answer_xp(uuid,integer),
  lockdin_private.can_stake(uuid), lockdin_private.battle_answer_rate(text), lockdin_private.group_battle_pot(),
  public.award_answer_xp(uuid,uuid,integer), public.close_stale_group_battles() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.xp_day_start(), lockdin_private.xp_lock(uuid[]), lockdin_private.answer_xp(uuid,integer),
  lockdin_private.can_stake(uuid), lockdin_private.battle_answer_rate(text), lockdin_private.group_battle_pot(),
  public.award_answer_xp(uuid,uuid,integer), public.close_stale_group_battles() TO service_role;
NOTIFY pgrst, 'reload schema';
