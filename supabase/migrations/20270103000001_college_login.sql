-- LOCKD.IN: only TAPMI Bengaluru college emails get in. Safe to run again.
-- Nothing changes for students until Admin turns "College email only" on.

-- 1. A profile counts as a TAPMI student once its college email was opened from a mail we sent.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS college_email text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS college_verified_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_college_email_idx ON public.profiles(lower(college_email)) WHERE college_email IS NOT NULL;

CREATE OR REPLACE FUNCTION lockdin_private.is_college_email(p_email text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT coalesce(lower(p_email) ~ '^[a-z0-9][a-z0-9._-]{0,60}\.tapmiblr20[0-9]{2}@learner\.manipal\.edu$', false)
$$;

-- 2. The switch, and who mails come from.
CREATE TABLE IF NOT EXISTS public.student_login_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  college_only boolean NOT NULL DEFAULT false,
  mail_from text NOT NULL DEFAULT 'noreply@tapmi-lockd.in' CHECK (char_length(mail_from) <= 254),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.student_login_settings(id) VALUES (true) ON CONFLICT DO NOTHING;

-- 3. One-time links. Only a fingerprint of the link, the code and the browser is kept, never the thing itself.
CREATE TABLE IF NOT EXISTS public.student_login_links (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  kind text NOT NULL CHECK (kind IN ('enter','move')),
  email text NOT NULL,
  full_name text,
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  browser_hash text NOT NULL,
  code_hash text NOT NULL,
  sealed_password text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CHECK ((kind = 'move') = (user_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS student_login_links_browser_idx ON public.student_login_links(browser_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS student_login_links_email_idx ON public.student_login_links(email, created_at DESC);

ALTER TABLE public.student_login_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_login_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_login_settings, public.student_login_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_login_settings, public.student_login_links TO service_role;

-- 4. Who is really a student, asked in one place.
CREATE OR REPLACE FUNCTION lockdin_private.college_only() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce((SELECT college_only FROM public.student_login_settings), false)
$$;

CREATE OR REPLACE FUNCTION lockdin_private.has_google(p_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT 1 FROM auth.users u JOIN auth.identities i ON i.user_id=u.id
    WHERE u.id=p_student AND u.email<>'' AND u.email_confirmed_at IS NOT NULL AND i.provider='google'
      AND i.identity_data->'email_verified'='true'::jsonb AND lower(i.identity_data->>'email')=lower(u.email))
$$;

CREATE OR REPLACE FUNCTION lockdin_private.identity_ok(p_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=p_student AND p.college_verified_at IS NOT NULL)
    OR (NOT lockdin_private.college_only() AND lockdin_private.has_google(p_student))
$$;
REVOKE ALL ON FUNCTION lockdin_private.is_college_email(text), lockdin_private.college_only(), lockdin_private.has_google(uuid),
  lockdin_private.identity_ok(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.is_college_email(text), lockdin_private.college_only(), lockdin_private.has_google(uuid),
  lockdin_private.identity_ok(uuid) TO service_role;

-- 5. The rules that used to ask for Google themselves.
CREATE OR REPLACE FUNCTION lockdin_private.hub_eligible(p_student uuid, p_access text DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
   SELECT 1 FROM public.profiles p CROSS JOIN public.hub_settings s
   LEFT JOIN public.hub_restrictions r ON r.student_id=p.id
   WHERE p.id=p_student AND p.status='approved' AND (p.role=ANY(s.eligible_roles)
     OR ('moderator'=ANY(s.eligible_roles) AND EXISTS(SELECT 1 FROM public.hub_moderators hm WHERE hm.student_id=p.id)))
   AND s.enabled AND NOT coalesce(r.blocked,false)
   AND lockdin_private.identity_ok(p.id)
   AND ((s.access='students' AND coalesce(p_access,'students')='students') OR lockdin_private.has_premium(p_student))
 )
$$;

CREATE OR REPLACE FUNCTION lockdin_private.battle_paid(p_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_student AND lockdin_private.has_premium(p_student)
   AND lockdin_private.identity_ok(p.id))
$$;

CREATE OR REPLACE FUNCTION lockdin_private.presence_eligible(p_student uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id=p_student AND p.status='approved' AND p.role='student'
      AND lower(p.email) NOT LIKE '%@example.com' AND lower(p.email) NOT LIKE 'test+%@%' AND lower(p.email) NOT LIKE '%@test.local'
      AND lockdin_private.identity_ok(p.id)
  )
$$;

CREATE OR REPLACE FUNCTION lockdin_private.activate_my_google_profile() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  UPDATE public.profiles p SET status='approved'
  WHERE p.id=(SELECT auth.uid()) AND p.status='pending' AND p.role='student'
    AND NOT lockdin_private.college_only() AND lockdin_private.has_google(p.id)
$$;

-- While the switch is on, nothing can approve a student without a college email, not even a tap in Admin.
CREATE OR REPLACE FUNCTION lockdin_private.keep_college_only() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.status='approved' AND NEW.college_verified_at IS NULL AND lockdin_private.college_only() THEN
    NEW.status := 'pending';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION lockdin_private.keep_college_only() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS keep_college_only ON public.profiles;
CREATE TRIGGER keep_college_only BEFORE INSERT OR UPDATE OF status, college_verified_at ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.keep_college_only();

-- 6. The switch itself. On: old Gmail accounts wait for a college email. Off: they work as before.
CREATE OR REPLACE FUNCTION public.set_college_only(p_on boolean) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE changed integer;
BEGIN
  IF p_on AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE college_verified_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Nobody has verified a college email yet.';
  END IF;
  UPDATE public.student_login_settings SET college_only=p_on, updated_at=now();
  IF p_on THEN
    UPDATE public.profiles SET status='pending' WHERE status='approved' AND college_verified_at IS NULL;
  ELSE
    UPDATE public.profiles SET status='approved' WHERE status='pending' AND lockdin_private.has_google(id);
  END IF;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END $$;

-- 7. What the site needs to know about an email before it opens the door.
CREATE OR REPLACE FUNCTION public.college_account(p_email text)
RETURNS TABLE(id uuid, auth_email text, verified boolean, google boolean, status text, paid boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT u.id, u.email::text, p.college_verified_at IS NOT NULL,
    EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id=u.id AND i.provider='google'),
    p.status, lockdin_private.membership_state(u.id)->>'paidUntil' IS NOT NULL
  FROM auth.users u JOIN public.profiles p ON p.id=u.id
  WHERE lower(p.college_email)=lower(p_email) OR lower(u.email)=lower(p_email)
  ORDER BY (p.college_verified_at IS NOT NULL) DESC LIMIT 1
$$;

-- Called only after the mail was opened. Turns the account into a verified TAPMI student.
CREATE OR REPLACE FUNCTION public.verify_college_student(p_student uuid, p_email text, p_name text DEFAULT NULL) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result text;
DECLARE home record;
BEGIN
  IF NOT lockdin_private.is_college_email(p_email) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Not a college email.';
  END IF;
  UPDATE public.profiles SET email=lower(p_email), college_email=lower(p_email),
    college_verified_at=coalesce(college_verified_at, now()),
    full_name=coalesce(nullif(btrim(p_name),''), full_name),
    status=CASE WHEN status='pending' THEN 'approved' ELSE status END
  WHERE id=p_student RETURNING status INTO result;
  IF result IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Student not found.'; END IF;
  -- tapmiblr2026 belongs in the batch that starts in 2026, when there is exactly one.
  SELECT min(b.id::text)::uuid AS batch, min(b.current_semester_id::text)::uuid AS semester, min(s.semester_number) AS number, count(*) AS many INTO home
  FROM public.batches b LEFT JOIN public.academic_semesters s ON s.id=b.current_semester_id
  WHERE b.status='active' AND substring(b.name from '(?:20)?([0-9]{2})(?![0-9])')=substring(p_email from 'tapmiblr20([0-9]{2})');
  IF home.many=1 THEN
    UPDATE public.profiles SET batch_id=home.batch, current_semester_id=coalesce(current_semester_id, home.semester),
      semester=CASE WHEN current_semester_id IS NULL THEN coalesce(home.number, semester) ELSE semester END
    WHERE id=p_student AND batch_id IS NULL;
  END IF;
  RETURN result;
END $$;

-- A student who signed up fresh and then brings the old Gmail account: the fresh one steps aside. Nothing is deleted.
CREATE OR REPLACE FUNCTION public.retire_fresh_account(p_student uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
  UPDATE public.profiles SET email='replaced-'||id||'@lockdin.invalid', college_email=NULL, college_verified_at=NULL, status='suspended', is_public=false
  WHERE id=p_student
$$;

REVOKE ALL ON FUNCTION public.set_college_only(boolean), public.college_account(text), public.verify_college_student(uuid,text,text),
  public.retire_fresh_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_college_only(boolean), public.college_account(text), public.verify_college_student(uuid,text,text),
  public.retire_fresh_account(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
