-- ============================================================================
-- LOCKD.IN Quiz Schema Migration
-- File: 00004_quiz_schema.sql
-- Description: Question bank, quiz attempts, and per-question answer tracking
--              for self-paced practice quizzes.
-- ============================================================================

-- ============================================================================
-- 1. QUESTION BANK
-- Central repository of quiz questions (AI-generated or manual).
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.question_bank (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id          UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    topic_id            UUID REFERENCES public.topics(id) ON DELETE SET NULL,
    question_text       TEXT NOT NULL,
    options             JSONB NOT NULL,   -- Array of 4 option strings
    correct_answer      INT NOT NULL
                        CHECK (correct_answer >= 0 AND correct_answer <= 3),
    explanation         TEXT,
    difficulty          TEXT NOT NULL DEFAULT 'medium'
                        CHECK (difficulty IN ('easy', 'medium', 'hard')),
    source_type         TEXT NOT NULL DEFAULT 'manual'
                        CHECK (source_type IN ('ai_generated', 'manual', 'demo')),
    source_reference    TEXT,
    ai_model            TEXT,
    status              TEXT NOT NULL DEFAULT 'draft'
                        CHECK (status IN ('draft', 'review', 'approved', 'rejected', 'archived')),
    review_notes        TEXT,
    reviewed_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_by          UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_question_bank_subject ON public.question_bank(subject_id);
CREATE INDEX IF NOT EXISTS idx_question_bank_topic ON public.question_bank(topic_id);
CREATE INDEX IF NOT EXISTS idx_question_bank_difficulty ON public.question_bank(difficulty);
CREATE INDEX IF NOT EXISTS idx_question_bank_status ON public.question_bank(status);
CREATE INDEX IF NOT EXISTS idx_question_bank_source ON public.question_bank(source_type);

COMMENT ON TABLE public.question_bank IS 'Central quiz question repository. Each question has 4 MCQ options (0-indexed), difficulty level, and a review workflow. Supports AI-generated and manually authored questions.';

-- ============================================================================
-- 2. QUIZ ATTEMPTS
-- Records of each quiz session taken by a student.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.quiz_attempts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject_id          UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    topic_id            UUID REFERENCES public.topics(id) ON DELETE SET NULL,
    difficulty          TEXT,
    total_questions     INT NOT NULL,
    correct_answers     INT NOT NULL DEFAULT 0,
    score               INT NOT NULL DEFAULT 0,
    time_taken_seconds  INT,
    completed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user ON public.quiz_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_subject ON public.quiz_attempts(subject_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_topic ON public.quiz_attempts(topic_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_created ON public.quiz_attempts(created_at DESC);

COMMENT ON TABLE public.quiz_attempts IS 'Quiz session records. Tracks total questions, correct answers, score, and time for each practice quiz taken by a student.';

-- ============================================================================
-- 3. QUIZ ANSWERS
-- Individual answers within a quiz attempt.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.quiz_answers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    attempt_id      UUID NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
    question_id     UUID NOT NULL REFERENCES public.question_bank(id) ON DELETE CASCADE,
    selected_answer INT,
    is_correct      BOOLEAN NOT NULL DEFAULT FALSE,
    time_taken_ms   INT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_answers_attempt ON public.quiz_answers(attempt_id);
CREATE INDEX IF NOT EXISTS idx_quiz_answers_question ON public.quiz_answers(question_id);

COMMENT ON TABLE public.quiz_answers IS 'Per-question answer records within a quiz attempt. Captures selected option, correctness, and response time in milliseconds.';
