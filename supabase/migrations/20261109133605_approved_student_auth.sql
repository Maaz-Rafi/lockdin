-- Auth-only setup. Do not apply the legacy demo schema to the hosted project.
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  nickname text,
  avatar_url text,
  semester integer NOT NULL DEFAULT 1,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student','moderator','admin')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','suspended','banned')),
  onboarding_completed boolean NOT NULL DEFAULT false,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profiles FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (nickname, is_public) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
CREATE POLICY profiles_read_self ON public.profiles FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = id);
CREATE POLICY profiles_update_display_self ON public.profiles FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id AND status = 'approved')
  WITH CHECK ((SELECT auth.uid()) = id AND status = 'approved');

CREATE SCHEMA IF NOT EXISTS lockdin_private;
REVOKE ALL ON SCHEMA lockdin_private FROM PUBLIC, anon, authenticated;
CREATE FUNCTION lockdin_private.create_student_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, nickname, avatar_url)
  VALUES (NEW.id, COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NULL, NEW.raw_user_meta_data->>'avatar_url')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION lockdin_private.create_student_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lockdin_create_student_profile AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION lockdin_private.create_student_profile();

CREATE FUNCTION lockdin_private.touch_profile()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION lockdin_private.touch_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lockdin_touch_profile BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION lockdin_private.touch_profile();

INSERT INTO public.profiles (id, email, full_name, avatar_url)
SELECT id, COALESCE(email, ''), COALESCE(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', split_part(email, '@', 1)),
  raw_user_meta_data->>'avatar_url' FROM auth.users
ON CONFLICT (id) DO NOTHING;
CREATE INDEX profiles_status_created_idx ON public.profiles(status, created_at DESC);
