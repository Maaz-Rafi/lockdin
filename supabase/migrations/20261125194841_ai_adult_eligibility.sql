-- Adult-only AI eligibility is an admin-recorded status. Do not store DOB or identity documents.
-- Existing profiles receive NULL and therefore remain blocked from student AI until verified.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ai_age_verified_at timestamptz;

COMMENT ON COLUMN public.profiles.ai_age_verified_at IS
  'Admin-recorded confirmation that this student is 18+ for adult-only AI access; no DOB or identity document is stored.';

CREATE OR REPLACE FUNCTION public.admin_set_ai_adult_access(
  p_actor text,
  p_student uuid,
  p_verified boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  updated_id uuid;
BEGIN
  IF p_actor IS NULL OR pg_catalog.length(pg_catalog.btrim(p_actor)) = 0 OR p_verified IS NULL THEN
    RAISE EXCEPTION 'Invalid AI eligibility operation';
  END IF;

  UPDATE public.profiles
     SET ai_age_verified_at = CASE WHEN p_verified THEN pg_catalog.clock_timestamp() ELSE NULL END
   WHERE id = p_student
     AND role = 'student'
     AND (NOT p_verified OR status = 'approved')
   RETURNING id INTO updated_id;

  IF updated_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.ai_gateway_audit(actor, action, settings)
  VALUES (
    p_actor,
    CASE WHEN p_verified THEN 'student_ai_adult_verified' ELSE 'student_ai_adult_revoked' END,
    pg_catalog.jsonb_build_object('student', p_student, 'eligible', p_verified)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_ai_adult_access(text, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_ai_adult_access(text, uuid, boolean) TO service_role;
