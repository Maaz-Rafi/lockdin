-- Stage 1 (Normalized Batches + Semesters + Strict Scoping & Per-Batch Rollout)

-- 1. Sequence for globally unique one-time student semester notices across all batches
CREATE SEQUENCE IF NOT EXISTS public.semester_rollout_notice_seq START WITH 100;

-- 2. Batches table (each active batch has its own current semester pointer)
CREATE TABLE IF NOT EXISTS public.batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  slug text NOT NULL UNIQUE CHECK (char_length(btrim(slug)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 400),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  current_semester_id uuid,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Expand legacy integer semester CHECK constraints on subjects & exam_events cleanly to 1..24
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'subjects_semester_check') THEN
    ALTER TABLE public.subjects DROP CONSTRAINT subjects_semester_check;
  END IF;
  ALTER TABLE public.subjects ADD CONSTRAINT subjects_semester_check CHECK (semester BETWEEN 1 AND 24);

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'exam_events_semester_check') THEN
    ALTER TABLE public.exam_events DROP CONSTRAINT exam_events_semester_check;
  END IF;
  ALTER TABLE public.exam_events ADD CONSTRAINT exam_events_semester_check CHECK (semester BETWEEN 1 AND 24);
END $$;

-- 3. Add batch_id to academic_semesters and profiles
ALTER TABLE public.academic_semesters
  ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES public.batches(id) ON DELETE RESTRICT;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES public.batches(id) ON DELETE SET NULL;

-- 4. Safe deterministic backfill for batches, academic_semesters.batch_id, and profiles.batch_id
DO $$
DECLARE
  v_default_batch_id uuid;
  v_sem_rec record;
  v_slug text;
BEGIN
  -- Create distinct batches from existing non-empty batch_label values
  FOR v_sem_rec IN
    SELECT DISTINCT btrim(batch_label) AS lbl
    FROM public.academic_semesters
    WHERE NULLIF(btrim(batch_label), '') IS NOT NULL
  LOOP
    v_slug := regexp_replace(lower(v_sem_rec.lbl), '[^a-z0-9]+', '-', 'g');
    v_slug := btrim(v_slug, '-');
    IF v_slug = '' THEN v_slug := 'batch'; END IF;
    INSERT INTO public.batches (name, slug, sort_order)
    VALUES (v_sem_rec.lbl, v_slug, 0)
    ON CONFLICT (name) DO NOTHING;
  END LOOP;

  -- Ensure default batch BBA '26 exists if no batch labels existed
  SELECT id INTO v_default_batch_id FROM public.batches ORDER BY sort_order ASC, created_at ASC LIMIT 1;
  IF v_default_batch_id IS NULL THEN
    INSERT INTO public.batches (name, slug, description, sort_order)
    VALUES ('BBA ''26', 'bba-26', 'TAPMI Bengaluru First-Year BBA Cohort', 0)
    ON CONFLICT (name) DO NOTHING;
    SELECT id INTO v_default_batch_id FROM public.batches WHERE slug = 'bba-26' LIMIT 1;
  END IF;

  -- Link academic_semesters matching batch_label, and blank-label ones only if unambiguous
  UPDATE public.academic_semesters a
  SET batch_id = b.id
  FROM public.batches b
  WHERE a.batch_id IS NULL
    AND NULLIF(btrim(a.batch_label), '') IS NOT NULL
    AND lower(btrim(a.batch_label)) = lower(btrim(b.name));

  IF (SELECT count(*) FROM public.batches WHERE status = 'active') = 1 THEN
    UPDATE public.academic_semesters
    SET batch_id = v_default_batch_id
    WHERE batch_id IS NULL;
  END IF;

  -- Assign batches.current_semester_id per batch safely
  UPDATE public.batches b
  SET current_semester_id = COALESCE(
    (
      SELECT a.id FROM public.academic_semesters a
      WHERE a.batch_id = b.id AND a.status = 'published' AND a.is_current = true
      ORDER BY a.sort_order ASC LIMIT 1
    ),
    (
      SELECT a.id FROM public.academic_semesters a
      WHERE a.batch_id = b.id AND a.status = 'published'
      ORDER BY a.sort_order ASC LIMIT 1
    )
  )
  WHERE b.current_semester_id IS NULL;

  -- Assign profiles.batch_id from their current semester or unambiguous single active batch
  UPDATE public.profiles p
  SET batch_id = a.batch_id
  FROM public.academic_semesters a
  WHERE p.batch_id IS NULL
    AND COALESCE(p.current_semester_id, p.academic_semester_id) = a.id
    AND a.batch_id IS NOT NULL;

  IF (SELECT count(*) FROM public.batches WHERE status = 'active') = 1 THEN
    UPDATE public.profiles
    SET batch_id = v_default_batch_id
    WHERE batch_id IS NULL AND role = 'student';
  END IF;

  -- Ensure each profile with a batch has current_semester_id defaulted to batch current semester
  UPDATE public.profiles p
  SET current_semester_id = b.current_semester_id,
      academic_semester_id = b.current_semester_id
  FROM public.batches b
  WHERE p.batch_id = b.id
    AND p.current_semester_id IS NULL
    AND b.current_semester_id IS NOT NULL;
END $$;

-- 5. Composite integrity: batches.current_semester_id MUST belong to that same batch and be published
CREATE UNIQUE INDEX IF NOT EXISTS academic_semesters_id_batch_uidx
  ON public.academic_semesters (id, batch_id);

CREATE OR REPLACE FUNCTION public.validate_batch_current_semester()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sem record;
BEGIN
  IF NEW.current_semester_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT id, batch_id, status INTO v_sem
  FROM public.academic_semesters
  WHERE id = NEW.current_semester_id;

  IF v_sem.id IS NULL THEN
    RAISE EXCEPTION 'Target semester % does not exist', NEW.current_semester_id;
  END IF;
  IF v_sem.batch_id IS DISTINCT FROM NEW.id THEN
    RAISE EXCEPTION 'Semester % does not belong to batch %', NEW.current_semester_id, NEW.id;
  END IF;
  IF v_sem.status <> 'published' THEN
    RAISE EXCEPTION 'Only published semesters can be set as current for batch %', NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_batch_current_semester ON public.batches;
CREATE TRIGGER trg_validate_batch_current_semester
  BEFORE INSERT OR UPDATE OF current_semester_id ON public.batches
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_batch_current_semester();

ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.batches FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.batches TO authenticated;
GRANT ALL ON public.batches TO service_role;
CREATE POLICY batches_authenticated_read
  ON public.batches FOR SELECT TO authenticated
  USING (status = 'active');

-- 6. Per-batch scheduled rollout table & updated student notice metadata
CREATE TABLE IF NOT EXISTS public.batch_semester_rollouts (
  batch_id uuid PRIMARY KEY REFERENCES public.batches(id) ON DELETE CASCADE,
  target_semester_id uuid REFERENCES public.academic_semesters(id) ON DELETE SET NULL,
  effective_from timestamptz,
  rollout_seq integer NOT NULL DEFAULT 0 CHECK (rollout_seq >= 0),
  applied_rollout_seq integer NOT NULL DEFAULT 0 CHECK (applied_rollout_seq >= 0),
  rollout_message text NOT NULL DEFAULT '',
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.batch_semester_rollouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.batch_semester_rollouts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.batch_semester_rollouts TO service_role;
CREATE POLICY batch_semester_rollouts_no_client
  ON public.batch_semester_rollouts FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

ALTER TABLE public.student_semester_notices
  ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES public.batches(id) ON DELETE SET NULL;

-- 7. Atomic per-batch current semester application & scheduler tick RPCs
CREATE OR REPLACE FUNCTION public.apply_batch_semester_rollout(p_batch_id uuid)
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
  v_notice_seq integer;
BEGIN
  SELECT * INTO v_cfg
  FROM public.batch_semester_rollouts
  WHERE batch_id = p_batch_id
  FOR UPDATE;

  IF v_cfg.batch_id IS NULL OR v_cfg.target_semester_id IS NULL THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'not_configured');
  END IF;

  IF v_cfg.applied_rollout_seq >= v_cfg.rollout_seq THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'already_applied', 'rollout_seq', v_cfg.rollout_seq);
  END IF;

  IF v_cfg.effective_from IS NOT NULL AND v_cfg.effective_from > now() THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'scheduled_future', 'effective_from', v_cfg.effective_from);
  END IF;

  SELECT id, name, semester_number, status, batch_id INTO v_sem
  FROM public.academic_semesters
  WHERE id = v_cfg.target_semester_id
    AND batch_id = p_batch_id
    AND status = 'published';

  IF v_sem.id IS NULL THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'target_semester_invalid');
  END IF;

  UPDATE public.academic_semesters
  SET is_current = (id = v_sem.id),
      updated_at = now()
  WHERE batch_id = p_batch_id
    AND is_current IS DISTINCT FROM (id = v_sem.id);

  UPDATE public.batches
  SET current_semester_id = v_sem.id,
      updated_at = now()
  WHERE id = p_batch_id;

  UPDATE public.profiles
  SET current_semester_id = v_sem.id,
      academic_semester_id = v_sem.id,
      semester = COALESCE(v_sem.semester_number, semester),
      updated_at = now()
  WHERE status = 'approved'
    AND batch_id = p_batch_id;

  GET DIAGNOSTICS v_moved = ROW_COUNT;

  v_notice_seq := nextval('public.semester_rollout_notice_seq');
  v_msg := COALESCE(
    NULLIF(btrim(v_cfg.rollout_message), ''),
    'Sem ' || COALESCE(v_sem.semester_number::text, '') || ' is live, I''ve moved you. You can switch back in Profile.'
  );

  INSERT INTO public.student_semester_notices (user_id, rollout_seq, semester_id, batch_id, message)
  SELECT p.id, v_notice_seq, v_sem.id, p_batch_id, v_msg
  FROM public.profiles p
  WHERE p.status = 'approved'
    AND p.batch_id = p_batch_id
  ON CONFLICT (user_id, rollout_seq) DO NOTHING;

  UPDATE public.batch_semester_rollouts
  SET applied_rollout_seq = v_cfg.rollout_seq,
      rollout_message = v_msg,
      updated_at = now()
  WHERE batch_id = p_batch_id;

  RETURN jsonb_build_object(
    'applied', true,
    'batch_id', p_batch_id,
    'semester_id', v_sem.id,
    'semester_name', v_sem.name,
    'students_moved', v_moved,
    'rollout_seq', v_cfg.rollout_seq
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.tick_batch_semester_rollouts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row record;
  v_results jsonb := '[]'::jsonb;
  v_res jsonb;
BEGIN
  FOR v_row IN
    SELECT batch_id
    FROM public.batch_semester_rollouts
    WHERE applied_rollout_seq < rollout_seq
      AND (effective_from IS NULL OR effective_from <= now())
  LOOP
    v_res := public.apply_batch_semester_rollout(v_row.batch_id);
    v_results := v_results || jsonb_build_array(v_res);
  END LOOP;
  RETURN jsonb_build_object('ticked', true, 'results', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public.validate_batch_current_semester() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_batch_semester_rollout(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tick_batch_semester_rollouts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_batch_semester_rollout(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.tick_batch_semester_rollouts() TO service_role;
