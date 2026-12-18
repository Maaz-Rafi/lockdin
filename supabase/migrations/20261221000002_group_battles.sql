-- Stage 3: Group Battles (Host-code 2..50 players) + Competition Tie Ranking + Global Leaderboard XP

-- 1. Extend student_xp_awards kind constraint to include group_battle
ALTER TABLE public.student_xp_awards DROP CONSTRAINT IF EXISTS student_xp_awards_kind_check;
ALTER TABLE public.student_xp_awards ADD CONSTRAINT student_xp_awards_kind_check
  CHECK (kind IN ('doubt_asked', 'doubt_solved', 'quiz', 'battle', 'mission', 'group_battle'));

DROP INDEX IF EXISTS public.student_xp_doubt_idx;
CREATE UNIQUE INDEX IF NOT EXISTS student_xp_doubt_idx
  ON public.student_xp_awards(kind, source_id)
  WHERE kind NOT IN ('quiz', 'battle', 'mission', 'group_battle');

-- 2. Group Battle Rooms
CREATE TABLE IF NOT EXISTS public.group_battle_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL CHECK (room_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  host_participates boolean NOT NULL DEFAULT true,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  chapter_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  question_count integer NOT NULL CHECK (question_count IN (5, 10, 15)),
  timer_seconds integer NOT NULL DEFAULT 30 CHECK (timer_seconds IN (15, 20, 30, 45, 60)),
  max_players integer NOT NULL DEFAULT 30 CHECK (max_players BETWEEN 2 AND 50),
  status text NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting', 'preparing', 'active', 'completed', 'cancelled', 'expired')),
  current_round integer,
  round_started_at timestamptz,
  round_deadline_at timestamptz,
  reveal_until timestamptz,
  preparation_error text,
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  ended_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '4 hours'),
  UNIQUE (host_id, request_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS group_battle_open_code_idx
  ON public.group_battle_rooms(room_code)
  WHERE status IN ('waiting', 'preparing', 'active');

CREATE INDEX IF NOT EXISTS group_battle_rooms_host_idx
  ON public.group_battle_rooms(host_id, created_at DESC);

-- 3. Group Battle Questions (server-only access; correct_index never leaked before reveal)
CREATE TABLE IF NOT EXISTS public.group_battle_questions (
  room_id uuid NOT NULL REFERENCES public.group_battle_rooms(id) ON DELETE CASCADE,
  round integer NOT NULL CHECK (round >= 0),
  question_text text NOT NULL,
  options jsonb NOT NULL,
  correct_index integer NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  explanation text NOT NULL DEFAULT '',
  source jsonb,
  PRIMARY KEY (room_id, round)
);

-- 4. Group Battle Participants
CREATE TABLE IF NOT EXISTS public.group_battle_participants (
  room_id uuid NOT NULL REFERENCES public.group_battle_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Student',
  is_host boolean NOT NULL DEFAULT false,
  is_playing boolean NOT NULL DEFAULT true,
  score integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  total_response_ms integer NOT NULL DEFAULT 0,
  final_rank integer,
  xp_awarded integer NOT NULL DEFAULT 0,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS group_battle_participants_user_idx
  ON public.group_battle_participants(user_id, joined_at DESC);

-- 5. Group Battle Answers (one per player per round)
CREATE TABLE IF NOT EXISTS public.group_battle_answers (
  room_id uuid NOT NULL REFERENCES public.group_battle_rooms(id) ON DELETE CASCADE,
  round integer NOT NULL CHECK (round >= 0),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  choice integer NOT NULL CHECK (choice BETWEEN 0 AND 3),
  is_correct boolean NOT NULL,
  points_earned integer NOT NULL DEFAULT 0,
  response_ms integer NOT NULL DEFAULT 0,
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, round, user_id)
);

-- 6. Strict RLS: service-role-only (all client reads/writes go through authenticated Next.js routes)
ALTER TABLE public.group_battle_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_battle_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_battle_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_battle_answers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.group_battle_rooms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.group_battle_questions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.group_battle_participants FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.group_battle_answers FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.group_battle_rooms TO service_role;
GRANT ALL ON public.group_battle_questions TO service_role;
GRANT ALL ON public.group_battle_participants TO service_role;
GRANT ALL ON public.group_battle_answers TO service_role;

DROP POLICY IF EXISTS group_battle_rooms_no_client ON public.group_battle_rooms;
CREATE POLICY group_battle_rooms_no_client ON public.group_battle_rooms FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS group_battle_questions_no_client ON public.group_battle_questions;
CREATE POLICY group_battle_questions_no_client ON public.group_battle_questions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS group_battle_participants_no_client ON public.group_battle_participants;
CREATE POLICY group_battle_participants_no_client ON public.group_battle_participants FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS group_battle_answers_no_client ON public.group_battle_answers;
CREATE POLICY group_battle_answers_no_client ON public.group_battle_answers FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- 7. Realtime private broadcast signals on group_battle:<room_id>
CREATE OR REPLACE FUNCTION lockdin_private.group_battle_signal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room uuid;
BEGIN
  v_room := CASE
    WHEN TG_TABLE_NAME = 'group_battle_rooms' THEN coalesce(NEW.id, OLD.id)
    ELSE coalesce(NEW.room_id, OLD.room_id)
  END;
  IF v_room IS NOT NULL THEN
    PERFORM realtime.send(
      jsonb_build_object('roomId', v_room),
      'changed',
      'group_battle:' || v_room::text,
      true
    );
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_group_battle_room_signal ON public.group_battle_rooms;
CREATE TRIGGER trg_group_battle_room_signal
  AFTER INSERT OR UPDATE ON public.group_battle_rooms
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.group_battle_signal();

DROP TRIGGER IF EXISTS trg_group_battle_participant_signal ON public.group_battle_participants;
CREATE TRIGGER trg_group_battle_participant_signal
  AFTER INSERT OR UPDATE OR DELETE ON public.group_battle_participants
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.group_battle_signal();

DROP TRIGGER IF EXISTS trg_group_battle_answer_signal ON public.group_battle_answers;
CREATE TRIGGER trg_group_battle_answer_signal
  AFTER INSERT ON public.group_battle_answers
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.group_battle_signal();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages' AND policyname = 'group_battle_receive'
  ) THEN
    CREATE POLICY group_battle_receive ON realtime.messages
      FOR SELECT TO authenticated
      USING (
        topic LIKE 'group_battle:%'
        AND EXISTS (
          SELECT 1 FROM public.group_battle_participants p
          WHERE p.room_id::text = substring(topic FROM '^group_battle:([0-9a-f-]{36})$')
            AND p.user_id = (SELECT auth.uid())
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages' AND policyname = 'group_battle_anon_guard'
  ) THEN
    CREATE POLICY group_battle_anon_guard ON realtime.messages
      AS RESTRICTIVE FOR ALL TO anon
      USING (topic NOT LIKE 'group_battle:%')
      WITH CHECK (topic NOT LIKE 'group_battle:%');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages' AND policyname = 'group_battle_publish_guard'
  ) THEN
    CREATE POLICY group_battle_publish_guard ON realtime.messages
      AS RESTRICTIVE FOR INSERT TO authenticated
      WITH CHECK (topic NOT LIKE 'group_battle:%');
  END IF;
END $$;

-- 8. Atomic Answer Submission & Speed Scoring
CREATE OR REPLACE FUNCTION public.submit_group_battle_answer(
  p_room_id uuid,
  p_user_id uuid,
  p_round integer,
  p_choice integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.group_battle_rooms;
  v_part public.group_battle_participants;
  v_q public.group_battle_questions;
  v_now timestamptz := clock_timestamp();
  v_elapsed_ms integer;
  v_window_ms integer;
  v_is_correct boolean;
  v_points integer := 0;
BEGIN
  IF p_choice < 0 OR p_choice > 3 THEN
    RAISE EXCEPTION 'Invalid choice index' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_room FROM public.group_battle_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND OR v_room.status <> 'active' OR v_room.current_round IS DISTINCT FROM p_round THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'round_closed');
  END IF;

  IF v_room.round_deadline_at IS NOT NULL AND v_now > v_room.round_deadline_at THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'deadline_passed');
  END IF;

  SELECT * INTO v_part FROM public.group_battle_participants
  WHERE room_id = p_room_id AND user_id = p_user_id AND is_playing = true FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'not_playing');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.group_battle_answers
    WHERE room_id = p_room_id AND round = p_round AND user_id = p_user_id
  ) THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'already_answered');
  END IF;

  SELECT * INTO v_q FROM public.group_battle_questions WHERE room_id = p_room_id AND round = p_round;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('accepted', false, 'reason', 'missing_question');
  END IF;

  v_window_ms := greatest(1000, v_room.timer_seconds * 1000);
  v_elapsed_ms := greatest(
    0,
    least(v_window_ms, floor(extract(epoch FROM (v_now - coalesce(v_room.round_started_at, v_now))) * 1000)::integer)
  );
  v_is_correct := (p_choice = v_q.correct_index);
  IF v_is_correct THEN
    v_points := 100 + floor(50.0 * greatest(0, v_window_ms - v_elapsed_ms)::numeric / v_window_ms::numeric)::integer;
  END IF;

  INSERT INTO public.group_battle_answers(room_id, round, user_id, choice, is_correct, points_earned, response_ms, answered_at)
  VALUES (p_room_id, p_round, p_user_id, p_choice, v_is_correct, v_points, v_elapsed_ms, v_now);

  UPDATE public.group_battle_participants
  SET score = score + v_points,
      correct_count = correct_count + (CASE WHEN v_is_correct THEN 1 ELSE 0 END),
      total_response_ms = total_response_ms + v_elapsed_ms,
      last_seen_at = v_now
  WHERE room_id = p_room_id AND user_id = p_user_id;

  RETURN jsonb_build_object('accepted', true, 'locked', true);
END;
$$;

-- 9. Atomic Finalize & Competition-Tie Ranking + Idempotent Global XP Award (200 / 100 / 50 / 10)
CREATE OR REPLACE FUNCTION public.finalize_group_battle(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room public.group_battle_rooms;
  v_rec record;
  v_xp integer;
  v_awarded_count integer := 0;
BEGIN
  SELECT * INTO v_room FROM public.group_battle_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('finalized', false, 'reason', 'not_found');
  END IF;

  IF v_room.status = 'completed' THEN
    RETURN jsonb_build_object('finalized', true, 'alreadyCompleted', true);
  END IF;

  FOR v_rec IN
    SELECT
      p.user_id,
      RANK() OVER (ORDER BY p.score DESC, p.correct_count DESC) AS comp_rank,
      EXISTS (
        SELECT 1 FROM public.group_battle_answers a
        WHERE a.room_id = p_room_id AND a.user_id = p.user_id
      ) AS answered_any
    FROM public.group_battle_participants p
    WHERE p.room_id = p_room_id
      AND p.is_playing = true
  LOOP
    IF NOT v_rec.answered_any THEN
      v_xp := 0;
    ELSIF v_rec.comp_rank = 1 THEN
      v_xp := 200;
    ELSIF v_rec.comp_rank = 2 THEN
      v_xp := 100;
    ELSIF v_rec.comp_rank = 3 THEN
      v_xp := 50;
    ELSE
      v_xp := 10;
    END IF;

    UPDATE public.group_battle_participants
    SET final_rank = v_rec.comp_rank::integer,
        xp_awarded = v_xp
    WHERE room_id = p_room_id AND user_id = v_rec.user_id;

    IF v_xp > 0 THEN
      INSERT INTO public.student_xp_awards(kind, source_id, student_id, points)
      VALUES ('group_battle', p_room_id, v_rec.user_id, v_xp)
      ON CONFLICT (kind, source_id, student_id) DO NOTHING;
      v_awarded_count := v_awarded_count + 1;
    END IF;
  END LOOP;

  UPDATE public.group_battle_rooms
  SET status = 'completed',
      ended_at = coalesce(ended_at, clock_timestamp()),
      reveal_until = NULL
  WHERE id = p_room_id;

  RETURN jsonb_build_object('finalized', true, 'awardedCount', v_awarded_count);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_group_battle_answer(uuid, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_group_battle_answer(uuid, uuid, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.finalize_group_battle(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_group_battle(uuid) TO service_role;
