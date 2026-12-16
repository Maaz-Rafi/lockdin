-- Stage 2 (Lockie Session 2.0): Unified Semester Model, Global Rollout & Universal Scoping

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS current_semester_id uuid REFERENCES public.academic_semesters(id) ON DELETE SET NULL;

-- Backfill unambiguous current_semester_id from existing academic_semester_id or current published semester
UPDATE public.profiles p
SET current_semester_id = COALESCE(
  p.academic_semester_id,
  (
    SELECT s.id
    FROM public.academic_semesters s
    WHERE s.status = 'published' AND s.is_current = true
    ORDER BY s.sort_order ASC
    LIMIT 1
  ),
  (
    SELECT s.id
    FROM public.academic_semesters s
    WHERE s.status = 'published' AND s.semester_number = p.semester
    ORDER BY s.sort_order ASC
    LIMIT 1
  )
)
WHERE p.current_semester_id IS NULL;

ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS credits numeric(3,1) CHECK (credits IS NULL OR (credits >= 0 AND credits <= 20));

ALTER TABLE public.exam_events
  ADD COLUMN IF NOT EXISTS semester_id uuid REFERENCES public.academic_semesters(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.app_semester_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  latest_semester_id uuid REFERENCES public.academic_semesters(id) ON DELETE SET NULL,
  effective_from timestamptz,
  rollout_seq integer NOT NULL DEFAULT 0 CHECK (rollout_seq >= 0),
  applied_rollout_seq integer NOT NULL DEFAULT 0 CHECK (applied_rollout_seq >= 0),
  rollout_message text NOT NULL DEFAULT '',
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.app_semester_settings (singleton, latest_semester_id, rollout_seq, applied_rollout_seq)
VALUES (
  true,
  (SELECT id FROM public.academic_semesters WHERE is_current = true AND status = 'published' LIMIT 1),
  0,
  0
)
ON CONFLICT (singleton) DO NOTHING;

ALTER TABLE public.app_semester_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_semester_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.app_semester_settings TO authenticated;
GRANT ALL ON public.app_semester_settings TO service_role;
CREATE POLICY app_semester_settings_read
  ON public.app_semester_settings FOR SELECT TO authenticated
  USING (true);

CREATE TABLE IF NOT EXISTS public.student_semester_notices (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rollout_seq integer NOT NULL CHECK (rollout_seq >= 1),
  semester_id uuid REFERENCES public.academic_semesters(id) ON DELETE SET NULL,
  message text NOT NULL,
  dismissed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, rollout_seq)
);

ALTER TABLE public.student_semester_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_semester_notices FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE (dismissed_at) ON public.student_semester_notices TO authenticated;
GRANT ALL ON public.student_semester_notices TO service_role;
CREATE POLICY student_semester_notices_select
  ON public.student_semester_notices FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY student_semester_notices_update
  ON public.student_semester_notices FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- Atomic global semester activation RPC (runs either immediately or when effective_from arrives)
CREATE OR REPLACE FUNCTION public.apply_latest_semester_rollout()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cfg record;
  v_sem record;
  v_moved integer := 0;
  v_msg text;
BEGIN
  SELECT * INTO v_cfg
  FROM public.app_semester_settings
  WHERE singleton = true
  FOR UPDATE;

  IF v_cfg.singleton IS NULL OR v_cfg.latest_semester_id IS NULL THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'not_configured');
  END IF;

  IF v_cfg.applied_rollout_seq >= v_cfg.rollout_seq THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'already_applied', 'rollout_seq', v_cfg.rollout_seq);
  END IF;

  IF v_cfg.effective_from IS NOT NULL AND v_cfg.effective_from > now() THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'scheduled_future', 'effective_from', v_cfg.effective_from);
  END IF;

  SELECT id, name, semester_number, status INTO v_sem
  FROM public.academic_semesters
  WHERE id = v_cfg.latest_semester_id AND status = 'published';

  IF v_sem.id IS NULL THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'target_semester_not_published');
  END IF;

  UPDATE public.academic_semesters
  SET is_current = (id = v_sem.id),
      updated_at = now()
  WHERE is_current IS DISTINCT FROM (id = v_sem.id);

  UPDATE public.profiles
  SET current_semester_id = v_sem.id,
      academic_semester_id = v_sem.id,
      semester = COALESCE(v_sem.semester_number, semester),
      updated_at = now()
  WHERE status = 'approved';

  GET DIAGNOSTICS v_moved = ROW_COUNT;

  v_msg := COALESCE(
    NULLIF(btrim(v_cfg.rollout_message), ''),
    v_sem.name || ' is live, I''ve moved you. You can change if you want from Profile Settings.'
  );

  INSERT INTO public.student_semester_notices (user_id, rollout_seq, semester_id, message)
  SELECT p.id, v_cfg.rollout_seq, v_sem.id, v_msg
  FROM public.profiles p
  WHERE p.status = 'approved'
  ON CONFLICT (user_id, rollout_seq) DO NOTHING;

  UPDATE public.app_semester_settings
  SET applied_rollout_seq = v_cfg.rollout_seq,
      rollout_message = v_msg,
      updated_at = now()
  WHERE singleton = true;

  RETURN jsonb_build_object(
    'applied', true,
    'rollout_seq', v_cfg.rollout_seq,
    'semester_id', v_sem.id,
    'semester_name', v_sem.name,
    'students_moved', v_moved
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_latest_semester_rollout() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_latest_semester_rollout() TO service_role;
