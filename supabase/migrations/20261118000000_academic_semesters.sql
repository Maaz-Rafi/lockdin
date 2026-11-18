-- Additive, backward-compatible scalable Academic Semester Management.
-- Safe for existing production/staging data: preserves all subjects, chapters, topics,
-- resources, student progress, quiz attempts, battle rooms, and rescue kit records.

CREATE TABLE IF NOT EXISTS public.academic_semesters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  semester_number int NOT NULL CHECK (semester_number BETWEEN 1 AND 24),
  academic_year text NOT NULL DEFAULT '' CHECK (char_length(academic_year) <= 40),
  batch_label text NOT NULL DEFAULT '' CHECK (char_length(batch_label) <= 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  sort_order int NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 10000),
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS academic_semesters_identity_uidx
  ON public.academic_semesters (
    lower(trim(name)),
    lower(trim(academic_year)),
    lower(trim(batch_label))
  );

CREATE INDEX IF NOT EXISTS academic_semesters_status_order_idx
  ON public.academic_semesters (status, sort_order, semester_number);

-- Join table allows subjects to be assigned to one or more semesters/academic years
-- without duplicating chapters, topics, or resource files, and ensures archiving a
-- semester never deletes or breaks existing subject records.
CREATE TABLE IF NOT EXISTS public.semester_subjects (
  semester_id uuid NOT NULL REFERENCES public.academic_semesters(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  sort_order int NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (semester_id, subject_id)
);

CREATE INDEX IF NOT EXISTS semester_subjects_subject_idx
  ON public.semester_subjects (subject_id);

CREATE INDEX IF NOT EXISTS semester_subjects_order_idx
  ON public.semester_subjects (semester_id, sort_order);

-- Optional nullable student-profile semester link for future cohort/batch progression.
-- Existing profiles.semester integer column remains intact and authoritative until opted in.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS academic_semester_id uuid REFERENCES public.academic_semesters(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS profiles_academic_semester_idx
  ON public.profiles (academic_semester_id)
  WHERE academic_semester_id IS NOT NULL;

-- Row-Level Security: strictly service-role managed via authenticated API routes.
-- Prevents direct client reads of draft/archived semesters or unauthorized writes.
ALTER TABLE public.academic_semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.semester_subjects ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.academic_semesters, public.semester_subjects FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.academic_semesters, public.semester_subjects TO service_role;

-- Maintain updated_at and bump shared learning catalog revision on any semester change.
DROP TRIGGER IF EXISTS touch_academic_semesters ON public.academic_semesters;
CREATE TRIGGER touch_academic_semesters
  BEFORE UPDATE ON public.academic_semesters
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.touch_profile();

DROP TRIGGER IF EXISTS bump_learning_catalog_revision ON public.academic_semesters;
CREATE TRIGGER bump_learning_catalog_revision
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.academic_semesters
  FOR EACH STATEMENT EXECUTE FUNCTION lockdin_private.bump_learning_catalog_revision();

DROP TRIGGER IF EXISTS bump_learning_catalog_revision ON public.semester_subjects;
CREATE TRIGGER bump_learning_catalog_revision
  AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.semester_subjects
  FOR EACH STATEMENT EXECUTE FUNCTION lockdin_private.bump_learning_catalog_revision();
