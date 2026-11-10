-- ============================================================================
-- LOCKD.IN Battle Arena Schema Migration
-- File: 00005_battle_schema.sql
-- Description: Real-time 1v1 battle rooms, participants, battle questions,
--              and answers with authoritative server-side timing and scoring.
-- ============================================================================

-- ============================================================================
-- 1. BATTLE ROOMS
-- Manages live 1v1 head-to-head quiz sessions.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.battle_rooms (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id          UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    topic_id            UUID REFERENCES public.topics(id) ON DELETE SET NULL,
    difficulty          TEXT NOT NULL DEFAULT 'medium'
                        CHECK (difficulty IN ('easy', 'medium', 'hard')),
    question_count      INT NOT NULL DEFAULT 10
                        CHECK (question_count IN (5, 10, 15)),
    time_per_question   INT NOT NULL DEFAULT 30, -- seconds
    max_score           INT NOT NULL DEFAULT 1000,
    room_code           TEXT NOT NULL UNIQUE,
    status              TEXT NOT NULL DEFAULT 'waiting'
                        CHECK (status IN ('waiting', 'ready', 'active', 'completed', 'cancelled', 'forfeited')),
    created_by          UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    winner_id           UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    current_question_index INT NOT NULL DEFAULT 0,
    question_started_at TIMESTAMPTZ,
    started_at          TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_battle_rooms_code ON public.battle_rooms(room_code);
CREATE INDEX IF NOT EXISTS idx_battle_rooms_status ON public.battle_rooms(status);
CREATE INDEX IF NOT EXISTS idx_battle_rooms_created_by ON public.battle_rooms(created_by);
CREATE INDEX IF NOT EXISTS idx_battle_rooms_subject ON public.battle_rooms(subject_id);

COMMENT ON TABLE public.battle_rooms IS 'Live 1v1 quiz match rooms with status lifecycle, timing rules, and winner tracking.';

-- ============================================================================
-- 2. BATTLE PARTICIPANTS
-- Max 2 participants per room for 1v1 matches.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.battle_participants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id         UUID NOT NULL REFERENCES public.battle_rooms(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    is_ready        BOOLEAN NOT NULL DEFAULT FALSE,
    score           INT NOT NULL DEFAULT 0,
    total_time_ms   INT NOT NULL DEFAULT 0,
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_battle_room_participant UNIQUE (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_battle_participants_room ON public.battle_participants(room_id);
CREATE INDEX IF NOT EXISTS idx_battle_participants_user ON public.battle_participants(user_id);

COMMENT ON TABLE public.battle_participants IS 'Players joined in a battle room. Stores ready state, match points, and total response time.';

-- ============================================================================
-- 3. BATTLE QUESTIONS
-- Set of approved questions curated for this specific battle match.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.battle_questions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id         UUID NOT NULL REFERENCES public.battle_rooms(id) ON DELETE CASCADE,
    question_id     UUID NOT NULL REFERENCES public.question_bank(id) ON DELETE CASCADE,
    question_order  INT NOT NULL,
    revealed_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_battle_room_order UNIQUE (room_id, question_order)
);

CREATE INDEX IF NOT EXISTS idx_battle_questions_room ON public.battle_questions(room_id);
CREATE INDEX IF NOT EXISTS idx_battle_questions_question ON public.battle_questions(question_id);

COMMENT ON TABLE public.battle_questions IS 'Ordered questions assigned to a battle room.';

-- ============================================================================
-- 4. BATTLE ANSWERS
-- Immutable answer logs per participant per battle question.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.battle_answers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id         UUID NOT NULL REFERENCES public.battle_rooms(id) ON DELETE CASCADE,
    question_id     UUID NOT NULL REFERENCES public.question_bank(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    selected_answer INT CHECK (selected_answer >= 0 AND selected_answer <= 3),
    is_correct      BOOLEAN NOT NULL DEFAULT FALSE,
    time_taken_ms   INT NOT NULL DEFAULT 0,
    answered_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_battle_user_answer UNIQUE (room_id, question_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_battle_answers_room ON public.battle_answers(room_id);
CREATE INDEX IF NOT EXISTS idx_battle_answers_user ON public.battle_answers(user_id);
CREATE INDEX IF NOT EXISTS idx_battle_answers_question ON public.battle_answers(question_id);

COMMENT ON TABLE public.battle_answers IS 'Per-question answers submitted by battle participants during live matches.';

