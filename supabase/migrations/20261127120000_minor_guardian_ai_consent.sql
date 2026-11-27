-- Guardian-consent eligibility pathway for under-18 students (kept strictly separate from profiles.ai_age_verified_at).
-- Do not set profiles.ai_age_verified_at for under-18 users.

CREATE TABLE IF NOT EXISTS public.ai_guardian_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  guardian_contact_hash text NOT NULL,
  verification_method text NOT NULL CHECK (verification_method IN ('admin_verified_guardian', 'signed_guardian_attestation')),
  ai_disclosure_accepted boolean NOT NULL DEFAULT false,
  processing_purpose_accepted boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('active', 'expired', 'withdrawn')),
  consented_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  withdrawn_at timestamptz,
  recorded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_guardian_consents_student_idx
  ON public.ai_guardian_consents(student_id, created_at DESC);

ALTER TABLE public.ai_guardian_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS no_client_access ON public.ai_guardian_consents;
CREATE POLICY no_client_access
  ON public.ai_guardian_consents
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

REVOKE ALL ON TABLE public.ai_guardian_consents FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_record_guardian_ai_consent(
  p_actor text,
  p_student uuid,
  p_guardian_contact_hash text,
  p_verification_method text,
  p_ai_disclosure_accepted boolean,
  p_processing_purpose_accepted boolean,
  p_expires_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  student_ok boolean;
  consent_id uuid;
BEGIN
  IF p_actor IS NULL OR pg_catalog.length(pg_catalog.btrim(p_actor)) = 0
     OR p_guardian_contact_hash IS NULL OR pg_catalog.length(pg_catalog.btrim(p_guardian_contact_hash)) < 16
     OR p_ai_disclosure_accepted IS DISTINCT FROM true
     OR p_processing_purpose_accepted IS DISTINCT FROM true
     OR p_expires_at IS NULL OR p_expires_at <= pg_catalog.clock_timestamp() THEN
    RAISE EXCEPTION 'Invalid guardian AI consent payload';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = p_student AND role = 'student' AND status = 'approved'
  ) INTO student_ok;
  IF NOT student_ok THEN
    RAISE EXCEPTION 'Approved student profile required';
  END IF;

  UPDATE public.ai_guardian_consents
     SET status = 'expired'
   WHERE student_id = p_student AND status = 'active';

  INSERT INTO public.ai_guardian_consents(
    student_id, guardian_contact_hash, verification_method,
    ai_disclosure_accepted, processing_purpose_accepted,
    status, consented_at, expires_at, recorded_by
  )
  VALUES (
    p_student, p_guardian_contact_hash, p_verification_method,
    true, true,
    'active', pg_catalog.clock_timestamp(), p_expires_at, p_actor
  )
  RETURNING id INTO consent_id;

  INSERT INTO public.ai_gateway_audit(actor, action, settings)
  VALUES (
    p_actor,
    'student_ai_guardian_consent_recorded',
    pg_catalog.jsonb_build_object('student', p_student, 'consent_id', consent_id, 'expires_at', p_expires_at)
  );

  RETURN consent_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_withdraw_guardian_ai_consent(
  p_actor text,
  p_student uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  changed_count integer;
BEGIN
  IF p_actor IS NULL OR pg_catalog.length(pg_catalog.btrim(p_actor)) = 0 THEN
    RAISE EXCEPTION 'Invalid guardian AI consent withdrawal';
  END IF;

  UPDATE public.ai_guardian_consents
     SET status = 'withdrawn',
         withdrawn_at = pg_catalog.clock_timestamp()
   WHERE student_id = p_student
     AND status = 'active';
  GET DIAGNOSTICS changed_count = ROW_COUNT;

  IF changed_count = 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.ai_gateway_audit(actor, action, settings)
  VALUES (
    p_actor,
    'student_ai_guardian_consent_withdrawn',
    pg_catalog.jsonb_build_object('student', p_student)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_guardian_ai_consent(text, uuid, text, text, boolean, boolean, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_record_guardian_ai_consent(text, uuid, text, text, boolean, boolean, timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.admin_withdraw_guardian_ai_consent(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_withdraw_guardian_ai_consent(text, uuid) TO service_role;
