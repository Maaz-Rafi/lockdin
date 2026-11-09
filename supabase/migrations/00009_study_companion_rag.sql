-- ========================================================================
-- LOCKD.IN Migration 00009: AI Study Companion & RAG Document Knowledge Base
-- ========================================================================

-- 1. Extend resources table with AI indexing fields
ALTER TABLE IF EXISTS resources 
  ADD COLUMN IF NOT EXISTS is_ai_enabled BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS indexing_status TEXT DEFAULT 'indexed',
  ADD COLUMN IF NOT EXISTS chunk_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_indexed_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS indexing_error TEXT;

-- 2. Document chunks for RAG search and source citations
CREATE TABLE IF NOT EXISTS document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  unit_id UUID REFERENCES units(id) ON DELETE SET NULL,
  chunk_index INTEGER NOT NULL,
  page_number INTEGER,
  section_title TEXT,
  content TEXT NOT NULL,
  token_count INTEGER DEFAULT 0,
  is_ai_enabled BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Search index for document chunks (Full Text Search)
CREATE INDEX IF NOT EXISTS idx_document_chunks_resource ON document_chunks(resource_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_subject ON document_chunks(subject_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_fts ON document_chunks USING gin(to_tsvector('english', content));

-- 3. Student Study Chat Sessions
CREATE TABLE IF NOT EXISTS study_chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  subject_id UUID REFERENCES subjects(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT 'New Study Session',
  selected_resource_ids TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_chat_sessions_user ON study_chat_sessions(user_id);

-- 4. Study Chat Messages
CREATE TABLE IF NOT EXISTS study_chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES study_chat_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  model_used TEXT NOT NULL DEFAULT 'gemini-2.0-flash',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_chat_messages_session ON study_chat_messages(session_id);

-- 5. AI Study Studio Artifacts (Flashcards, Study Notes, Revision, etc.)
CREATE TABLE IF NOT EXISTS study_studio_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES study_chat_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tool_type TEXT NOT NULL CHECK (tool_type IN ('flashcards', 'notes', 'revision', 'questions', 'explain_simply', 'problem_solver')),
  title TEXT NOT NULL,
  content JSONB NOT NULL,
  selected_resource_ids TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_studio_artifacts_user ON study_studio_artifacts(user_id);

-- 6. Row Level Security Policies
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_studio_artifacts ENABLE ROW LEVEL SECURITY;

-- Document Chunks: Read allowed for approved students on published resources; Admins manage all
CREATE POLICY "Approved students can view chunks of published resources"
  ON document_chunks FOR SELECT
  USING (
    is_ai_enabled = true 
    AND EXISTS (
      SELECT 1 FROM resources r 
      WHERE r.id = document_chunks.resource_id 
      AND r.status = 'published'
    )
  );

CREATE POLICY "Admins have full access to document chunks"
  ON document_chunks FOR ALL
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Chat Sessions: Users manage their own sessions
CREATE POLICY "Users can manage own study sessions"
  ON study_chat_sessions FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins can view all study sessions"
  ON study_chat_sessions FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Chat Messages: Users manage their own messages
CREATE POLICY "Users can manage own study messages"
  ON study_chat_messages FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins can view all study messages"
  ON study_chat_messages FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Studio Artifacts: Users manage their own studio artifacts
CREATE POLICY "Users can manage own studio artifacts"
  ON study_studio_artifacts FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins can view all studio artifacts"
  ON study_studio_artifacts FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

