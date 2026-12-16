-- Stage 4 (Lockie Session 2.0): Site-Wide Floating Assistant Knowledge & Full Document Teaching Cache

-- 1. Lockie Site Knowledge (verified student platform features & routes, admin-editable with rollback)
CREATE TABLE IF NOT EXISTS public.lockie_site_knowledge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (char_length(slug) > 0),
  title text NOT NULL,
  category text NOT NULL DEFAULT 'navigation' CHECK (category IN ('navigation', 'study', 'practice', 'membership', 'support')),
  route text NOT NULL,
  summary text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  keywords text[] NOT NULL DEFAULT ARRAY[]::text[],
  is_published boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lockie_site_knowledge_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  knowledge_id uuid NOT NULL REFERENCES public.lockie_site_knowledge(id) ON DELETE CASCADE,
  version integer NOT NULL,
  title text NOT NULL,
  route text NOT NULL,
  summary text NOT NULL,
  body text NOT NULL,
  keywords text[] NOT NULL DEFAULT ARRAY[]::text[],
  edit_note text NOT NULL DEFAULT '',
  edited_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (knowledge_id, version)
);

ALTER TABLE public.lockie_site_knowledge ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lockie_site_knowledge FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.lockie_site_knowledge TO authenticated;
GRANT ALL ON public.lockie_site_knowledge TO service_role;
CREATE POLICY lockie_site_knowledge_read
  ON public.lockie_site_knowledge FOR SELECT TO authenticated
  USING (is_published = true);

ALTER TABLE public.lockie_site_knowledge_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lockie_site_knowledge_versions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lockie_site_knowledge_versions TO service_role;
CREATE POLICY lockie_site_knowledge_versions_no_client
  ON public.lockie_site_knowledge_versions FOR ALL TO authenticated, anon
  USING (false)
  WITH CHECK (false);

-- Seed ONLY verified existing student routes
INSERT INTO public.lockie_site_knowledge (slug, title, category, route, summary, body, keywords, is_published)
VALUES
  ('dashboard', 'Student Dashboard', 'navigation', '/dashboard', 'Daily overview with exam countdown, tasks, and quick actions.', 'Your main LOCKD.IN home showing upcoming semester exams, your tasks list, Pick up where you left off, and shortcuts to Vault, Rescue Kit, Quiz Arena, and Battle Arena.', ARRAY['home', 'dashboard', 'countdown', 'tasks'], true),
  ('guide', 'Lockie Session (Guide Mode)', 'study', '/guide', 'Step-by-step AI personal teacher grounded in TAPMI slides.', 'Choose a subject or chapter in your active semester, prep for your upcoming exam, solve structured math or concept questions, and pause anytime with Done for today.', ARRAY['guide', 'lockie', 'session', 'tutor', 'roadmap', 'mindmap'], true),
  ('subjects', 'Subjects & Syllabus Progress', 'study', '/subjects', 'Browse active-semester subjects, chapters, and completion checkboxes.', 'View every subject in your current semester, mark syllabus chapters complete cleanly, and open chapter materials or practice.', ARRAY['subjects', 'chapters', 'syllabus', 'progress', 'completion'], true),
  ('subjects-syllabus', 'Official Exam Syllabus', 'study', '/subjects/syllabus', 'Mid-Sem and End-Sem chapter scope across your subjects.', 'Filter syllabus topics by Mid-Sem or End-Sem to see exactly what is tested in upcoming exams.', ARRAY['syllabus', 'midsem', 'endsem', 'scope'], true),
  ('vault', 'The Notes Vault', 'study', '/vault', 'Search and preview professor PPTs, PDFs, handwritten notes, and past papers.', 'Filter official TAPMI slides and notes by subject, chapter, type, or search query, bookmark materials, and open full-screen document preview or allowed downloads.', ARRAY['vault', 'notes', 'slides', 'ppt', 'pdf', 'past papers', 'downloads'], true),
  ('study-companion', 'AI Study Companion', 'study', '/study-companion', 'Chat with selected course PDFs/PPTs or personal notes with citations.', 'Select course sources or upload personal notes to generate cited study summaries, flashcards, or exam-style answers grounded in your materials.', ARRAY['ai', 'study companion', 'rag', 'flashcards', 'personal notes'], true),
  ('rescue-kit', 'Last-Night Rescue Kit', 'practice', '/rescue-kit', 'High-yield rapid revision sheets, trap warnings, and warmup drills before exams.', 'Access condensed high-yield points, exam traps, and rapid pre-exam drills tailored to upcoming exams.', ARRAY['rescue kit', 'last minute', 'formula', 'revision', 'exam tomorrow'], true),
  ('quiz', 'Solo Quiz Arena', 'practice', '/quiz', 'Timed solo chapter quizzes calibrated for Easy, Medium, and Hard difficulty.', 'Practise solo chapter quizzes pulled from approved course question banks and track accuracy across topics.', ARRAY['quiz', 'practice', 'mcq', 'solo'], true),
  ('arena', 'Battle Arena', 'practice', '/arena', 'Live 1v1 multiplayer academic duels with classmates.', 'Create or join a live 1v1 Battle Arena room for a subject, race the timer on approved questions, and climb the XP leaderboard.', ARRAY['battle', 'arena', 'duel', '1v1', 'multiplayer'], true),
  ('leaderboard', 'Leaderboard', 'practice', '/leaderboard', 'Friendly XP standings across TAPMI BBA peers.', 'Check your current XP and see weekly/overall standings alongside classmates.', ARRAY['leaderboard', 'xp', 'rank'], true),
  ('community', 'Community Feed', 'study', '/community', 'Discuss classes, share updates, and stay connected with your cohort.', 'Read and post cohort discussions in a moderated student space.', ARRAY['community', 'posts', 'feed'], true),
  ('doubts', 'Doubt Drop', 'study', '/doubts', 'Ask peers and top students academic doubts by subject.', 'Post academic questions tagged by subject and browse solved student doubts.', ARRAY['doubt', 'doubts', 'ask peer'], true),
  ('toppers', 'Topper''s Corner', 'study', '/toppers', 'Curated advice and strategies from high-scoring seniors.', 'Read approved exam prep tips and strategy notes shared in Topper''s Corner.', ARRAY['toppers', 'tips', 'seniors', 'strategy'], true),
  ('premium', 'LOCKD+ & Launch Pass', 'membership', '/premium', 'Unlock unlimited AI teaching, document explanations, and practice features.', 'View LOCKD+ plans and active Launch Pass benefits or check your current access.', ARRAY['premium', 'lockd+', 'launch pass', 'upgrade', 'billing'], true),
  ('settings', 'Profile & Semester Settings', 'support', '/settings', 'Manage your display name, active semester, theme, and study preferences.', 'Switch your active study semester anytime, update notification preferences, or switch between Light and Dark themes.', ARRAY['settings', 'profile', 'semester', 'theme', 'dark mode', 'switch semester'], true),
  ('privacy', 'Privacy & Data Commitments', 'support', '/privacy', 'Details on watermark policy and 90-day Lockie session retention.', 'Inspect LOCKD.IN privacy disclosures, zero-PII watermarks, and AI session retention policies.', ARRAY['privacy', 'retention', 'watermark', 'data'], true)
ON CONFLICT (slug) DO NOTHING;

-- 2. Full-Document Explanation Cache (strictly keyed by resource_id + source_checksum + format_version)
CREATE TABLE IF NOT EXISTS public.guide_document_explanations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id text NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
  resource_version_id uuid REFERENCES public.resource_versions(id) ON DELETE SET NULL,
  source_checksum text NOT NULL CHECK (char_length(source_checksum) > 0),
  format_version integer NOT NULL DEFAULT 1,
  overview text NOT NULL DEFAULT '',
  sections_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  citations_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  admin_pinned boolean NOT NULL DEFAULT false,
  is_shared boolean NOT NULL DEFAULT false,
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  edited_by text,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS guide_doc_explanations_shared_idx
  ON public.guide_document_explanations (resource_id, source_checksum, format_version)
  WHERE is_shared = true;

CREATE UNIQUE INDEX IF NOT EXISTS guide_doc_explanations_private_idx
  ON public.guide_document_explanations (requested_by, resource_id, source_checksum, format_version)
  WHERE is_shared = false AND requested_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS guide_doc_explanations_status_idx
  ON public.guide_document_explanations (status, admin_pinned DESC, updated_at DESC);

ALTER TABLE public.guide_document_explanations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_document_explanations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.guide_document_explanations TO authenticated;
GRANT ALL ON public.guide_document_explanations TO service_role;
CREATE POLICY guide_doc_explanations_select
  ON public.guide_document_explanations FOR SELECT TO authenticated
  USING (
    requested_by = (SELECT auth.uid())
    OR (is_shared = true AND status = 'approved')
  );

-- 3. Seed site_assistant feature gate (with 3 free trial credits, Launch Pass eligible)
INSERT INTO public.feature_gates (feature_key, tier, daily_limit, free_trial_credits, enabled, title, description)
VALUES (
  'site_assistant',
  'premium',
  50,
  3,
  true,
  'Site-Wide Lockie Assistant',
  'Floating Lockie copilot available across study pages for navigation, quick answers, and source lookup.'
)
ON CONFLICT (feature_key) DO NOTHING;
