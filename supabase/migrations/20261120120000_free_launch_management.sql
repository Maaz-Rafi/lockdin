-- Add configurable duration metadata without changing any existing campaign
-- state or membership/payment rows. The initial campaign remains disabled.
ALTER TABLE public.membership_campaign
  ADD COLUMN duration_days integer NOT NULL DEFAULT 30
  CHECK (duration_days BETWEEN 1 AND 365);

UPDATE public.membership_campaign
SET duration_days = LEAST(365, GREATEST(1,
  (expires_at AT TIME ZONE 'Asia/Kolkata')::date - (starts_at AT TIME ZONE 'Asia/Kolkata')::date))
WHERE starts_at IS NOT NULL AND expires_at IS NOT NULL AND expires_at > starts_at;

CREATE FUNCTION public.free_launch_save(
  p_actor text,
  p_title text,
  p_description text,
  p_starts_at timestamptz,
  p_duration_days integer,
  p_enabled boolean
) RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE
  saved public.membership_campaign%ROWTYPE;
  ends_at timestamptz;
BEGIN
  IF nullif(btrim(p_actor), '') IS NULL OR p_title IS NULL OR nullif(btrim(p_title), '') IS NULL OR
     length(btrim(p_title)) > 100 OR length(coalesce(p_description, '')) > 300 OR
     p_duration_days IS NULL OR p_duration_days NOT BETWEEN 1 AND 365 OR p_enabled IS NULL OR
     (p_enabled AND p_starts_at IS NULL) THEN
    RAISE EXCEPTION 'invalid free launch configuration';
  END IF;

  IF p_starts_at IS NOT NULL THEN
    ends_at := ((p_starts_at AT TIME ZONE 'Asia/Kolkata') + make_interval(days => p_duration_days))
      AT TIME ZONE 'Asia/Kolkata';
  END IF;

  UPDATE public.membership_campaign
  SET enabled = p_enabled,
      title = btrim(p_title),
      description = coalesce(btrim(p_description), ''),
      starts_at = p_starts_at,
      expires_at = ends_at,
      duration_days = p_duration_days
  WHERE singleton
  RETURNING * INTO saved;
  IF NOT FOUND THEN RAISE EXCEPTION 'free launch configuration is missing'; END IF;

  INSERT INTO public.membership_audit(actor, action, record_id, detail)
  VALUES (btrim(p_actor), 'free-launch-save', 'singleton', jsonb_build_object(
    'enabled', saved.enabled, 'title', saved.title, 'starts_at', saved.starts_at,
    'expires_at', saved.expires_at, 'duration_days', saved.duration_days));
  RETURN to_jsonb(saved);
END
$$;

CREATE FUNCTION public.free_launch_end(p_actor text) RETURNS jsonb
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE saved public.membership_campaign%ROWTYPE;
BEGIN
  IF nullif(btrim(p_actor), '') IS NULL THEN RAISE EXCEPTION 'invalid actor'; END IF;
  UPDATE public.membership_campaign SET enabled = false WHERE singleton RETURNING * INTO saved;
  IF NOT FOUND THEN RAISE EXCEPTION 'free launch configuration is missing'; END IF;
  INSERT INTO public.membership_audit(actor, action, record_id, detail)
  VALUES (btrim(p_actor), 'free-launch-end', 'singleton', jsonb_build_object(
    'enabled', false, 'starts_at', saved.starts_at, 'expires_at', saved.expires_at,
    'duration_days', saved.duration_days));
  RETURN to_jsonb(saved);
END
$$;

REVOKE ALL ON FUNCTION public.free_launch_save(text,text,text,timestamptz,integer,boolean),
  public.free_launch_end(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.free_launch_save(text,text,text,timestamptz,integer,boolean),
  public.free_launch_end(text) TO service_role;
