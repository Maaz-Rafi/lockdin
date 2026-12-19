-- Fix Group Battle trigger 42703 ("record new has no field room_id") & expand profile avatars to 60 presets

-- 1. Split trigger functions so group_battle_rooms NEVER references NEW.room_id
CREATE OR REPLACE FUNCTION lockdin_private.group_battle_room_signal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room uuid;
BEGIN
  v_room := coalesce(NEW.id, OLD.id);
  IF v_room IS NOT NULL
     AND to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL
     AND EXISTS (SELECT 1 FROM pg_inherits WHERE inhparent = to_regclass('realtime.messages')) THEN
    BEGIN
      PERFORM realtime.send(
        jsonb_build_object('roomId', v_room),
        'changed',
        'group_battle:' || v_room::text,
        true
      );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION lockdin_private.group_battle_child_signal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_room uuid;
BEGIN
  v_room := coalesce(NEW.room_id, OLD.room_id);
  IF v_room IS NOT NULL
     AND to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL
     AND EXISTS (SELECT 1 FROM pg_inherits WHERE inhparent = to_regclass('realtime.messages')) THEN
    BEGIN
      PERFORM realtime.send(
        jsonb_build_object('roomId', v_room),
        'changed',
        'group_battle:' || v_room::text,
        true
      );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_group_battle_room_signal ON public.group_battle_rooms;
CREATE TRIGGER trg_group_battle_room_signal
  AFTER INSERT OR UPDATE ON public.group_battle_rooms
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.group_battle_room_signal();

DROP TRIGGER IF EXISTS trg_group_battle_participant_signal ON public.group_battle_participants;
CREATE TRIGGER trg_group_battle_participant_signal
  AFTER INSERT OR UPDATE OR DELETE ON public.group_battle_participants
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.group_battle_child_signal();

DROP TRIGGER IF EXISTS trg_group_battle_answer_signal ON public.group_battle_answers;
CREATE TRIGGER trg_group_battle_answer_signal
  AFTER INSERT ON public.group_battle_answers
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.group_battle_child_signal();

-- 2. Expand profile avatar key constraint & default assignment from 16 -> 60 presets
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_avatar_key_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_avatar_key_check
  CHECK (avatar_key IS NULL OR avatar_key ~ '^lockdin-avatar-(0[1-9]|[1-5][0-9]|60)$');

CREATE OR REPLACE FUNCTION public.assign_default_profile_avatar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_idx integer;
BEGIN
  IF NEW.avatar_key IS NULL THEN
    v_idx := (abs(hashtext(coalesce(NEW.id::text, NEW.email, 'lockdin'))) % 60) + 1;
    NEW.avatar_key := 'lockdin-avatar-' || lpad(v_idx::text, 2, '0');
  END IF;
  RETURN NEW;
END;
$$;
