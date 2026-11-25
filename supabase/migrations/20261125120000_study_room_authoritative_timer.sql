ALTER TABLE public.hub_spaces
  ADD COLUMN timer_state text NOT NULL DEFAULT 'idle' CHECK(timer_state IN ('idle','running','paused','completed')),
  ADD COLUMN timer_duration_seconds integer NOT NULL DEFAULT 1500 CHECK(timer_duration_seconds BETWEEN 60 AND 14400),
  ADD COLUMN timer_started_at timestamptz,
  ADD COLUMN timer_ends_at timestamptz,
  ADD COLUMN timer_remaining_seconds integer NOT NULL DEFAULT 0 CHECK(timer_remaining_seconds BETWEEN 0 AND 14400);

CREATE FUNCTION public.hub_room_timer(p_student uuid,p_space uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE room public.hub_spaces;
DECLARE remaining integer;
BEGIN
  SELECT * INTO room FROM public.hub_spaces WHERE id=p_space AND kind='room' AND archived_at IS NULL;
  IF NOT FOUND OR NOT lockdin_private.hub_can_read(p_student,p_space) THEN
    RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Room not available.';
  END IF;
  remaining := CASE WHEN room.timer_state='running' THEN greatest(0,ceil(extract(epoch FROM (room.timer_ends_at-now())))::integer)
    WHEN room.timer_state='paused' THEN room.timer_remaining_seconds ELSE 0 END;
  RETURN jsonb_build_object('state',CASE WHEN room.timer_state='running' AND remaining=0 THEN 'completed' ELSE room.timer_state END,
    'durationSeconds',room.timer_duration_seconds,'remainingSeconds',remaining,'startedAt',room.timer_started_at,
    'endsAt',room.timer_ends_at,'serverNow',now());
END $$;

CREATE FUNCTION public.hub_room_timer_change(p_student uuid,p_space uuid,p_action text,p_duration integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE room public.hub_spaces;
DECLARE remaining integer;
DECLARE at timestamptz := now();
BEGIN
  SELECT * INTO room FROM public.hub_spaces WHERE id=p_space AND kind='room' AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT lockdin_private.hub_can_read(p_student,p_space) THEN
    RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Room not available.';
  END IF;
  IF room.owner_id IS DISTINCT FROM p_student THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Only the room owner can control the shared timer.';
  END IF;
  IF p_action='start' THEN
    IF p_duration IS NULL OR p_duration NOT BETWEEN 60 AND 14400 THEN
      RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Choose a timer from 1 minute to 4 hours.';
    END IF;
    UPDATE public.hub_spaces SET timer_state='running',timer_duration_seconds=p_duration,
      timer_remaining_seconds=p_duration,timer_started_at=at,timer_ends_at=at+make_interval(secs=>p_duration) WHERE id=p_space;
  ELSIF p_action='pause' AND room.timer_state='running' THEN
    remaining:=greatest(0,ceil(extract(epoch FROM (room.timer_ends_at-at)))::integer);
    UPDATE public.hub_spaces SET timer_state=CASE WHEN remaining=0 THEN 'completed' ELSE 'paused' END,
      timer_remaining_seconds=remaining,timer_started_at=NULL,timer_ends_at=NULL WHERE id=p_space;
  ELSIF p_action='resume' AND room.timer_state='paused' AND room.timer_remaining_seconds>0 THEN
    UPDATE public.hub_spaces SET timer_state='running',timer_started_at=at,
      timer_ends_at=at+make_interval(secs=>room.timer_remaining_seconds) WHERE id=p_space;
  ELSIF p_action='reset' THEN
    UPDATE public.hub_spaces SET timer_state='idle',timer_remaining_seconds=0,timer_started_at=NULL,timer_ends_at=NULL WHERE id=p_space;
  ELSE
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='That timer action is not available.';
  END IF;
  RETURN public.hub_room_timer(p_student,p_space);
END $$;

REVOKE ALL ON FUNCTION public.hub_room_timer(uuid,uuid),public.hub_room_timer_change(uuid,uuid,text,integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hub_room_timer(uuid,uuid),public.hub_room_timer_change(uuid,uuid,text,integer) TO service_role;
