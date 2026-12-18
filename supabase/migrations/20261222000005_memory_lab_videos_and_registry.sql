-- Stage 5: Memory Lab & Watch It Instead (Approved Semester-Scoped Student Read, Admin Curation)

CREATE TABLE IF NOT EXISTS public.memory_aids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  unit_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 220),
  aid_type text NOT NULL DEFAULT 'mnemonic'
    CHECK (aid_type IN ('mnemonic', 'story', 'acronym', 'visual_anchor', 'contrast_table')),
  mnemonic text NOT NULL CHECK (char_length(mnemonic) BETWEEN 1 AND 600),
  explanation text NOT NULL DEFAULT '',
  formula_cue text NOT NULL DEFAULT '',
  source_label text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  is_featured boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS memory_aids_subject_status_idx
  ON public.memory_aids (subject_id, status, unit_id);

ALTER TABLE public.memory_aids ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.memory_aids FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.memory_aids TO authenticated;
GRANT ALL ON public.memory_aids TO service_role;

DROP POLICY IF EXISTS memory_aids_approved_student_read ON public.memory_aids;
CREATE POLICY memory_aids_approved_student_read
  ON public.memory_aids FOR SELECT TO authenticated
  USING (
    status = 'approved'
    AND EXISTS (
      SELECT 1
      FROM public.subjects s
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE s.id = memory_aids.subject_id
        AND s.status = 'published'
        AND (p.semester_id IS NULL OR s.semester_id IS NULL OR s.semester_id = p.semester_id OR s.semester = p.semester)
    )
  );

CREATE TABLE IF NOT EXISTS public.video_recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  unit_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 240),
  youtube_url text NOT NULL CHECK (youtube_url ~* '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/'),
  video_id text NOT NULL CHECK (char_length(video_id) BETWEEN 3 AND 32),
  channel_title text NOT NULL DEFAULT '',
  duration_label text NOT NULL DEFAULT '',
  why_it_helps text NOT NULL DEFAULT '',
  transcript_summary text NOT NULL DEFAULT '',
  source_kind text NOT NULL DEFAULT 'curated' CHECK (source_kind IN ('curated', 'youtube_api')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS video_recommendations_subject_status_idx
  ON public.video_recommendations (subject_id, status, unit_id);

ALTER TABLE public.video_recommendations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.video_recommendations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.video_recommendations TO authenticated;
GRANT ALL ON public.video_recommendations TO service_role;

DROP POLICY IF EXISTS video_recommendations_approved_student_read ON public.video_recommendations;
CREATE POLICY video_recommendations_approved_student_read
  ON public.video_recommendations FOR SELECT TO authenticated
  USING (
    status = 'approved'
    AND EXISTS (
      SELECT 1
      FROM public.subjects s
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE s.id = video_recommendations.subject_id
        AND s.status = 'published'
        AND (p.semester_id IS NULL OR s.semester_id IS NULL OR s.semester_id = p.semester_id OR s.semester = p.semester)
    )
  );
