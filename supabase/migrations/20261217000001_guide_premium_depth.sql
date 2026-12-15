-- Guide Mode Phase 2: Premium Depth
-- Explain This cache + versioning, Concept Notes + versioning, Likely Exam Questions,
-- Generation jobs, and Idempotent Quiz/Battle mastery feedback events.

-- 1. Explain This cache
CREATE TABLE IF NOT EXISTS public.guide_explanations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id text NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
  resource_version_id uuid REFERENCES public.resource_versions(id) ON DELETE SET NULL,
  page_number integer NOT NULL CHECK (page_number >= 1),
  mode text NOT NULL CHECK (mode IN ('eli5', 'exam_answer', 'tapmi_case')),
  source_hash text NOT NULL CHECK (char_length(source_hash) > 0),
  explanation_content text NOT NULL DEFAULT '',
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  admin_pinned boolean NOT NULL DEFAULT false,
  is_shared boolean NOT NULL DEFAULT false,
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  edited_by text,
  approved_by text,
  approved_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  readable_status text NOT NULL DEFAULT 'readable' CHECK (readable_status IN ('readable', 'insufficient_text')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS guide_explanations_shared_cache_idx
  ON public.guide_explanations (resource_id, page_number, mode, COALESCE(resource_version_id::text, ''), source_hash)
  WHERE is_shared = true;

CREATE UNIQUE INDEX IF NOT EXISTS guide_explanations_private_cache_idx
  ON public.guide_explanations (requested_by, resource_id, page_number, mode, COALESCE(resource_version_id::text, ''), source_hash)
  WHERE is_shared = false AND requested_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS guide_explanations_status_idx
  ON public.guide_explanations (status, admin_pinned DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.guide_explanation_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  explanation_id uuid NOT NULL REFERENCES public.guide_explanations(id) ON DELETE CASCADE,
  version integer NOT NULL,
  explanation_content text NOT NULL,
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL CHECK (status IN ('draft', 'approved', 'rejected')),
  edited_by text,
  edit_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (explanation_id, version)
);

-- 2. Concept Notes per topic
CREATE TABLE IF NOT EXISTS public.topic_concept_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  content text NOT NULL,
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_hash text NOT NULL CHECK (char_length(source_hash) > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by text,
  approved_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS topic_concept_notes_approved_unique_idx
  ON public.topic_concept_notes (topic_id)
  WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS topic_concept_notes_status_idx
  ON public.topic_concept_notes (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.topic_concept_note_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_note_id uuid NOT NULL REFERENCES public.topic_concept_notes(id) ON DELETE CASCADE,
  version integer NOT NULL,
  content text NOT NULL,
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL CHECK (status IN ('draft', 'approved', 'rejected')),
  edited_by text,
  edit_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (concept_note_id, version)
);

-- 3. Likely Exam Questions per topic
CREATE TABLE IF NOT EXISTS public.topic_exam_question_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  suggested_marks integer CHECK (suggested_marks IS NULL OR suggested_marks BETWEEN 1 AND 100),
  expected_length text NOT NULL DEFAULT 'short' CHECK (expected_length IN ('short', 'medium', 'long')),
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  source_kind text NOT NULL DEFAULT 'ai_draft' CHECK (source_kind IN ('past_paper', 'syllabus_weightage', 'ai_draft')),
  source_references jsonb NOT NULL DEFAULT '[]'::jsonb,
  relevance_reason text NOT NULL DEFAULT '',
  professor_hinted boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS topic_exam_questions_topic_status_idx
  ON public.topic_exam_question_suggestions (topic_id, status, updated_at DESC);

-- 4. Generation Jobs queue & failure tracking
CREATE TABLE IF NOT EXISTS public.guide_generation_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type text NOT NULL CHECK (job_type IN ('explanation', 'concept_note', 'exam_questions', 'quiz')),
  target_key text NOT NULL,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  error_message text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guide_generation_jobs_status_idx
  ON public.guide_generation_jobs (status, created_at DESC);

-- 5. Idempotent Quiz/Battle mastery feedback events
CREATE TABLE IF NOT EXISTS public.quiz_mastery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_kind text NOT NULL CHECK (source_kind IN ('quiz_arena', 'battle_arena', 'guide_quiz')),
  source_ref text NOT NULL,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  score integer NOT NULL CHECK (score >= 0),
  total integer NOT NULL CHECK (total > 0),
  weak_topic_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  replanned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source_kind, source_ref)
);

-- RLS Policies
ALTER TABLE public.guide_explanations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_explanations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_explanations TO authenticated;
GRANT ALL ON public.guide_explanations TO service_role;
CREATE POLICY guide_explanations_student_read
  ON public.guide_explanations FOR SELECT TO authenticated
  USING (
    (status = 'approved' AND is_shared = true)
    OR requested_by = (SELECT auth.uid())
  );

ALTER TABLE public.guide_explanation_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_explanation_versions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guide_explanation_versions TO service_role;

ALTER TABLE public.topic_concept_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_concept_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.topic_concept_notes TO authenticated;
GRANT ALL ON public.topic_concept_notes TO service_role;
CREATE POLICY topic_concept_notes_approved_read
  ON public.topic_concept_notes FOR SELECT TO authenticated
  USING (status = 'approved');

ALTER TABLE public.topic_concept_note_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_concept_note_versions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.topic_concept_note_versions TO service_role;

ALTER TABLE public.topic_exam_question_suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_exam_question_suggestions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.topic_exam_question_suggestions TO authenticated;
GRANT ALL ON public.topic_exam_question_suggestions TO service_role;
CREATE POLICY topic_exam_questions_approved_read
  ON public.topic_exam_question_suggestions FOR SELECT TO authenticated
  USING (status = 'approved');

ALTER TABLE public.guide_generation_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_generation_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guide_generation_jobs TO service_role;

ALTER TABLE public.quiz_mastery_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quiz_mastery_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quiz_mastery_events TO authenticated;
GRANT ALL ON public.quiz_mastery_events TO service_role;
CREATE POLICY quiz_mastery_events_owner_read
  ON public.quiz_mastery_events FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
