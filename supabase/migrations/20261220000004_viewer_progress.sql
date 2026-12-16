-- Stage 5 (Lockie Session 2.0): Viewer Last-Page & Zoom Persistence

CREATE TABLE IF NOT EXISTS public.student_document_progress (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  resource_id text NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
  last_page integer NOT NULL DEFAULT 1 CHECK (last_page >= 1 AND last_page <= 1000),
  last_zoom integer NOT NULL DEFAULT 100 CHECK (last_zoom >= 10 AND last_zoom <= 1000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, resource_id)
);

CREATE INDEX IF NOT EXISTS student_document_progress_updated_idx
  ON public.student_document_progress (user_id, updated_at DESC);

ALTER TABLE public.student_document_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_document_progress FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_document_progress TO authenticated;
GRANT ALL ON public.student_document_progress TO service_role;

CREATE POLICY student_document_progress_owner
  ON public.student_document_progress FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
