-- LOCKD.IN: "College email only" and the free launch buttons in Admin work on Supabase. Safe to run again.
-- Supabase refuses an UPDATE without a WHERE from the website, even when the table only has one row.
-- Running this switches nothing on or off.

CREATE OR REPLACE FUNCTION public.set_college_only(p_on boolean) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE changed integer;
BEGIN
  IF p_on AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE college_verified_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Nobody has verified a college email yet.';
  END IF;
  UPDATE public.student_login_settings SET college_only=p_on, updated_at=now() WHERE id;
  IF p_on THEN
    UPDATE public.profiles SET status='pending' WHERE status='approved' AND college_verified_at IS NULL;
  ELSE
    UPDATE public.profiles SET status='approved' WHERE status='pending' AND lockdin_private.has_google(id);
  END IF;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END $$;
REVOKE ALL ON FUNCTION public.set_college_only(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_college_only(boolean) TO service_role;

-- The same two words are missing in the free launch part of membership_admin. The rest of it stays exactly as it is.
DO $do$
DECLARE body text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO body FROM pg_catalog.pg_proc p
    WHERE p.oid = to_regprocedure('public.membership_admin(text,text,text,jsonb)');
  IF body IS NOT NULL THEN
    body := replace(body, 'starts_at=opens,expires_at=closes;', 'starts_at=opens,expires_at=closes WHERE singleton;');
    body := replace(body, 'UPDATE public.membership_campaign SET enabled=false;', 'UPDATE public.membership_campaign SET enabled=false WHERE singleton;');
    EXECUTE body;
  END IF;
END $do$;

NOTIFY pgrst, 'reload schema';
