-- Stage 1 (Lockie Session 2.0): Difficulty Ladder, Structured Question Metadata, Autosave & Resume

ALTER TABLE public.guide_sessions
  ADD COLUMN IF NOT EXISTS selected_chapter_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  ADD COLUMN IF NOT EXISTS difficulty_level text NOT NULL DEFAULT 'hard'
    CHECK (difficulty_level IN ('easy', 'medium', 'hard', 'exam_killer')),
  ADD COLUMN IF NOT EXISTS current_chunk_index integer NOT NULL DEFAULT 0 CHECK (current_chunk_index >= 0),
  ADD COLUMN IF NOT EXISTS autosaved_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS resume_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.battle_bank
  ADD COLUMN IF NOT EXISTS question_type text NOT NULL DEFAULT 'mcq',
  ADD COLUMN IF NOT EXISTS answer_type text NOT NULL DEFAULT 'mcq',
  ADD COLUMN IF NOT EXISTS answer_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS validation_method text NOT NULL DEFAULT 'exact_choice',
  ADD COLUMN IF NOT EXISTS marking_rubric jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS hint_ladder jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS worked_solution jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.guide_session_settings
  ADD COLUMN IF NOT EXISTS default_difficulty text NOT NULL DEFAULT 'hard'
    CHECK (default_difficulty IN ('easy', 'medium', 'hard', 'exam_killer'));
