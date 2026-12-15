-- Stage 4: Prepared Content Pipeline, Session Settings & 90-Day Retention Cleanup

CREATE TABLE IF NOT EXISTS public.guide_session_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  mastery_threshold integer NOT NULL DEFAULT 80 CHECK (mastery_threshold BETWEEN 50 AND 100),
  daily_free_limit integer NOT NULL DEFAULT 2 CHECK (daily_free_limit BETWEEN 0 AND 20),
  hint_ladder_enabled boolean NOT NULL DEFAULT true,
  break_interval_minutes integer NOT NULL DEFAULT 25 CHECK (break_interval_minutes BETWEEN 10 AND 90),
  hinglish_default boolean NOT NULL DEFAULT false,
  kill_switch_sessions boolean NOT NULL DEFAULT false,
  kill_switch_sample_papers boolean NOT NULL DEFAULT false,
  kill_switch_share_cards boolean NOT NULL DEFAULT false,
  retention_days integer NOT NULL DEFAULT 90 CHECK (retention_days BETWEEN 7 AND 365),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.guide_session_settings (singleton)
VALUES (true)
ON CONFLICT (singleton) DO NOTHING;

ALTER TABLE public.guide_session_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_session_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_session_settings TO authenticated;
GRANT ALL ON public.guide_session_settings TO service_role;
CREATE POLICY guide_session_settings_read
  ON public.guide_session_settings FOR SELECT TO authenticated
  USING (true);

CREATE TABLE IF NOT EXISTS public.guide_content_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  unit_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  item_kind text NOT NULL CHECK (
    item_kind IN ('lesson_chunk', 'check_question', 'mastery_quiz', 'one_liner', 'mindmap_node_meta')
  ),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 220),
  content text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  quality_flag boolean NOT NULL DEFAULT false,
  quality_note text NOT NULL DEFAULT '',
  reviewed_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guide_content_items_subject_status_idx
  ON public.guide_content_items (subject_id, status, item_kind);

ALTER TABLE public.guide_content_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_content_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_content_items TO authenticated;
GRANT ALL ON public.guide_content_items TO service_role;
CREATE POLICY guide_content_items_approved_read
  ON public.guide_content_items FOR SELECT TO authenticated
  USING (status = 'approved');

CREATE TABLE IF NOT EXISTS public.guide_content_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  requested_by text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  items_generated integer NOT NULL DEFAULT 0,
  error_message text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

ALTER TABLE public.guide_content_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_content_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guide_content_jobs TO service_role;

-- Scheduled 90-day cleanup helper for expired Lockie sessions (turns cascade cleanly)
CREATE OR REPLACE FUNCTION public.purge_expired_guide_sessions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM public.guide_sessions
  WHERE expires_at <= now();
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_guide_sessions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_guide_sessions() TO service_role;
