-- Topic Graph extension on public.topics, deterministic study plans, mastery, conversations, and quality feedback

-- 1. Extend existing public.topics cleanly without breaking managed_learning or Classic catalog
ALTER TABLE public.topics
  ALTER COLUMN unit_id DROP NOT NULL;

ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES public.subjects(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS parent_topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS level text NOT NULL DEFAULT 'topic',
  ADD COLUMN IF NOT EXISTS importance integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS exam_weightage numeric(5,2) NOT NULL DEFAULT 1.00,
  ADD COLUMN IF NOT EXISTS admin_pin boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pin_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pin_actor text,
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
  ADD COLUMN IF NOT EXISTS syllabus_version uuid REFERENCES public.syllabus_revisions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS ai_generated boolean NOT NULL DEFAULT false;

-- Backfill subject_id from existing units rows
UPDATE public.topics t
SET subject_id = u.subject_id
FROM public.units u
WHERE t.unit_id = u.id
  AND t.subject_id IS NULL;

ALTER TABLE public.topics DROP CONSTRAINT IF EXISTS topics_status_check;
ALTER TABLE public.topics ADD CONSTRAINT topics_status_check
  CHECK (status IN ('draft', 'approved', 'published', 'archived'));

ALTER TABLE public.topics DROP CONSTRAINT IF EXISTS topics_level_check;
ALTER TABLE public.topics ADD CONSTRAINT topics_level_check
  CHECK (level IN ('unit', 'chapter', 'topic', 'subtopic'));

ALTER TABLE public.topics DROP CONSTRAINT IF EXISTS topics_importance_check;
ALTER TABLE public.topics ADD CONSTRAINT topics_importance_check
  CHECK (importance BETWEEN 1 AND 5);

ALTER TABLE public.topics DROP CONSTRAINT IF EXISTS topics_weightage_check;
ALTER TABLE public.topics ADD CONSTRAINT topics_weightage_check
  CHECK (exam_weightage >= 0 AND exam_weightage <= 100);

ALTER TABLE public.topics DROP CONSTRAINT IF EXISTS topics_scope_check;
ALTER TABLE public.topics ADD CONSTRAINT topics_scope_check
  CHECK (unit_id IS NOT NULL OR subject_id IS NOT NULL);

ALTER TABLE public.topics DROP CONSTRAINT IF EXISTS topics_no_self_parent;
ALTER TABLE public.topics ADD CONSTRAINT topics_no_self_parent
  CHECK (parent_topic_id IS NULL OR parent_topic_id <> id);

CREATE INDEX IF NOT EXISTS topics_subject_status_order_idx
  ON public.topics (subject_id, status, sort_order);

CREATE INDEX IF NOT EXISTS topics_parent_idx
  ON public.topics (parent_topic_id);

CREATE OR REPLACE FUNCTION public.sync_topic_subject_from_unit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.unit_id IS NOT NULL AND NEW.subject_id IS NULL THEN
    SELECT u.subject_id INTO NEW.subject_id
    FROM public.units u
    WHERE u.id = NEW.unit_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS topics_sync_subject ON public.topics;
CREATE TRIGGER topics_sync_subject
  BEFORE INSERT OR UPDATE OF unit_id, subject_id ON public.topics
  FOR EACH ROW EXECUTE FUNCTION public.sync_topic_subject_from_unit();

-- 2. Prerequisites, Resource links, Question links, and Worker Builder Jobs
CREATE TABLE IF NOT EXISTS public.topic_prerequisites (
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  prerequisite_topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (topic_id, prerequisite_topic_id),
  CHECK (topic_id <> prerequisite_topic_id)
);

CREATE TABLE IF NOT EXISTS public.topic_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  resource_id text NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
  page_start integer CHECK (page_start IS NULL OR page_start >= 1),
  page_end integer CHECK (page_end IS NULL OR page_end >= 1),
  relationship_type text NOT NULL DEFAULT 'primary_reading'
    CHECK (relationship_type IN ('primary_reading', 'slides', 'summary', 'practice_sheet', 'revision')),
  status text NOT NULL DEFAULT 'approved' CHECK (status IN ('draft', 'approved', 'rejected')),
  confidence numeric(4,3) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  evidence_excerpt text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (page_end IS NULL OR page_start IS NULL OR page_end >= page_start)
);

CREATE UNIQUE INDEX IF NOT EXISTS topic_resources_unique_idx
  ON public.topic_resources (topic_id, resource_id, coalesce(page_start, 0));

CREATE TABLE IF NOT EXISTS public.topic_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.battle_bank(id) ON DELETE CASCADE,
  relationship_type text NOT NULL DEFAULT 'checkpoint'
    CHECK (relationship_type IN ('diagnostic', 'practice', 'checkpoint', 'exam_style')),
  status text NOT NULL DEFAULT 'approved' CHECK (status IN ('draft', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic_id, question_id)
);

CREATE TABLE IF NOT EXISTS public.topic_graph_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  requested_by text NOT NULL,
  topics_drafted integer NOT NULL DEFAULT 0,
  resources_linked integer NOT NULL DEFAULT 0,
  questions_linked integer NOT NULL DEFAULT 0,
  error_message text,
  lease_token uuid,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS topic_graph_jobs_queue_idx
  ON public.topic_graph_jobs (status, created_at);

-- RLS for Topic Graph tables (students see approved/published only; service_role manages admin edits & jobs)
ALTER TABLE public.topic_prerequisites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_prerequisites FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.topic_prerequisites TO authenticated;
GRANT ALL ON public.topic_prerequisites TO service_role;
CREATE POLICY topic_prereq_student_read
  ON public.topic_prerequisites FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.topics t
      WHERE t.id = topic_prerequisites.topic_id
        AND t.status IN ('approved', 'published')
    )
    AND EXISTS (
      SELECT 1 FROM public.topics p
      WHERE p.id = topic_prerequisites.prerequisite_topic_id
        AND p.status IN ('approved', 'published')
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.id = (SELECT auth.uid()) AND pr.status = 'approved'
    )
  );

ALTER TABLE public.topic_resources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_resources FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.topic_resources TO authenticated;
GRANT ALL ON public.topic_resources TO service_role;
CREATE POLICY topic_resources_student_read
  ON public.topic_resources FOR SELECT TO authenticated
  USING (
    status = 'approved'
    AND EXISTS (
      SELECT 1 FROM public.topics t
      WHERE t.id = topic_resources.topic_id
        AND t.status IN ('approved', 'published')
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.id = (SELECT auth.uid()) AND pr.status = 'approved'
    )
  );

ALTER TABLE public.topic_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.topic_questions TO authenticated;
GRANT ALL ON public.topic_questions TO service_role;
CREATE POLICY topic_questions_student_read
  ON public.topic_questions FOR SELECT TO authenticated
  USING (
    status = 'approved'
    AND EXISTS (
      SELECT 1 FROM public.topics t
      WHERE t.id = topic_questions.topic_id
        AND t.status IN ('approved', 'published')
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles pr
      WHERE pr.id = (SELECT auth.uid()) AND pr.status = 'approved'
    )
  );

ALTER TABLE public.topic_graph_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_graph_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.topic_graph_jobs TO service_role;
CREATE POLICY topic_graph_jobs_no_client_access
  ON public.topic_graph_jobs FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

-- 3. Deterministic Study Plans, Missions, and Topic Mastery
CREATE TABLE IF NOT EXISTS public.study_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  exam_id uuid REFERENCES public.exam_events(id) ON DELETE SET NULL,
  target_exam_at timestamptz,
  available_hours_per_day numeric(3,1) NOT NULL DEFAULT 2.0
    CHECK (available_hours_per_day >= 0.5 AND available_hours_per_day <= 8.0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'completed')),
  version integer NOT NULL DEFAULT 1,
  replan_reason text NOT NULL DEFAULT '',
  generated_at timestamptz NOT NULL DEFAULT now(),
  last_replanned_at timestamptz,
  UNIQUE (user_id, subject_id)
);

CREATE TABLE IF NOT EXISTS public.plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  study_plan_id uuid NOT NULL REFERENCES public.study_plans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  mission_type text NOT NULL CHECK (mission_type IN ('learn', 'read', 'practice', 'checkpoint')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  scheduled_date date NOT NULL,
  estimated_minutes integer NOT NULL CHECK (estimated_minutes BETWEEN 5 AND 180),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'skipped')),
  display_order integer NOT NULL DEFAULT 0,
  resource_id text REFERENCES public.resources(id) ON DELETE SET NULL,
  page_start integer CHECK (page_start IS NULL OR page_start >= 1),
  page_end integer CHECK (page_end IS NULL OR page_end >= 1),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS plan_items_user_date_idx
  ON public.plan_items (user_id, scheduled_date, status, display_order);

CREATE TABLE IF NOT EXISTS public.topic_mastery (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
  mastery_score integer NOT NULL DEFAULT 0 CHECK (mastery_score BETWEEN 0 AND 100),
  mastery_level text NOT NULL DEFAULT 'untouched'
    CHECK (mastery_level IN ('untouched', 'shaky', 'strong')),
  confidence numeric(4,3) NOT NULL DEFAULT 0.000 CHECK (confidence >= 0 AND confidence <= 1),
  last_assessed_at timestamptz,
  evidence_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, topic_id)
);

ALTER TABLE public.study_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.study_plans FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.study_plans TO authenticated;
GRANT ALL ON public.study_plans TO service_role;
CREATE POLICY study_plans_owner_read
  ON public.study_plans FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.plan_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.plan_items TO authenticated;
GRANT ALL ON public.plan_items TO service_role;
CREATE POLICY plan_items_owner_read
  ON public.plan_items FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.topic_mastery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.topic_mastery FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.topic_mastery TO authenticated;
GRANT ALL ON public.topic_mastery TO service_role;
CREATE POLICY topic_mastery_owner_read
  ON public.topic_mastery FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 4. Lockie Guide Conversations & Quality Queue Feedback (strict owner-only student access)
CREATE TABLE IF NOT EXISTS public.guide_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  topic_id uuid REFERENCES public.topics(id) ON DELETE SET NULL,
  questions_asked_first_session integer NOT NULL DEFAULT 0,
  last_asked_question_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.guide_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.guide_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL CHECK (char_length(content) <= 20000),
  cards jsonb NOT NULL DEFAULT '[]'::jsonb,
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  lockie_state text NOT NULL DEFAULT 'idle',
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);

CREATE INDEX IF NOT EXISTS guide_messages_conv_created_idx
  ON public.guide_messages (conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.guide_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.guide_conversations(id) ON DELETE SET NULL,
  message_id uuid REFERENCES public.guide_messages(id) ON DELETE SET NULL,
  rating text NOT NULL CHECK (rating IN ('up', 'down')),
  reason text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 500),
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  assistant_excerpt text NOT NULL DEFAULT '' CHECK (char_length(assistant_excerpt) <= 400),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved')),
  admin_note text NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 500),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guide_feedback_status_idx
  ON public.guide_feedback (status, created_at DESC);

ALTER TABLE public.guide_conversations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_conversations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_conversations TO authenticated;
GRANT ALL ON public.guide_conversations TO service_role;
CREATE POLICY guide_conversations_owner_read
  ON public.guide_conversations FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.guide_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_messages TO authenticated;
GRANT ALL ON public.guide_messages TO service_role;
CREATE POLICY guide_messages_owner_read
  ON public.guide_messages FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.guide_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.guide_feedback TO authenticated;
GRANT ALL ON public.guide_feedback TO service_role;
CREATE POLICY guide_feedback_owner_read
  ON public.guide_feedback FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY guide_feedback_owner_insert
  ON public.guide_feedback FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
