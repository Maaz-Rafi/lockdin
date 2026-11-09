-- ============================================================================
-- LOCKD.IN Gamification, Tournaments & Invitations Schema
-- File: 00006_gamification_schema.sql
-- Description: Achievements, bounded XP awards, leaderboards, tournaments,
--              and student invitation codes.
-- ============================================================================

-- ============================================================================
-- 1. ACHIEVEMENTS
-- Pre-configured milestone badges students can unlock.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.achievements (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                TEXT NOT NULL,
    description         TEXT NOT NULL,
    icon                TEXT NOT NULL DEFAULT 'Award',
    category            TEXT NOT NULL DEFAULT 'academic'
                        CHECK (category IN ('academic', 'social', 'battle', 'contribution')),
    requirement_type    TEXT NOT NULL,
    requirement_value   INT NOT NULL DEFAULT 1,
    xp_reward           INT NOT NULL DEFAULT 50,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. USER ACHIEVEMENTS
-- Unlocked achievements per student.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_achievements (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    achievement_id      UUID NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
    earned_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_user_achievement UNIQUE (user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON public.user_achievements(user_id);

-- ============================================================================
-- 3. XP EVENTS
-- Authoritative server-recorded XP transactions with bounded daily limits.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.xp_events (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount              INT NOT NULL,
    source_type         TEXT NOT NULL
                        CHECK (source_type IN ('quiz', 'battle', 'contribution', 'achievement', 'admin')),
    source_id           UUID,
    description         TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_xp_events_user ON public.xp_events(user_id);
CREATE INDEX IF NOT EXISTS idx_xp_events_created ON public.xp_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_xp_events_source ON public.xp_events(user_id, source_type, created_at);

-- ============================================================================
-- 4. LEADERBOARD PERIODS
-- Defines weekly and monthly competition windows.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.leaderboard_periods (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_type         TEXT NOT NULL
                        CHECK (period_type IN ('weekly', 'monthly', 'all_time')),
    start_date          TIMESTAMPTZ NOT NULL,
    end_date            TIMESTAMPTZ NOT NULL,
    category            TEXT NOT NULL DEFAULT 'quiz_battle'
                        CHECK (category IN ('contribution', 'quiz_battle')),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 5. TOURNAMENTS
-- Organized knockout or round-robin student competitions.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tournaments (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    TEXT NOT NULL,
    description             TEXT,
    subject_id              UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
    difficulty              TEXT NOT NULL DEFAULT 'medium'
                            CHECK (difficulty IN ('easy', 'medium', 'hard')),
    max_participants        INT NOT NULL DEFAULT 8
                            CHECK (max_participants IN (4, 8, 16, 32)),
    status                  TEXT NOT NULL DEFAULT 'draft'
                            CHECK (status IN ('draft', 'registration', 'active', 'completed', 'cancelled')),
    registration_deadline   TIMESTAMPTZ,
    starts_at               TIMESTAMPTZ,
    created_by              UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tournaments_status ON public.tournaments(status);

-- ============================================================================
-- 6. TOURNAMENT PARTICIPANTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tournament_participants (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id   UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    seed            INT,
    status          TEXT NOT NULL DEFAULT 'registered'
                    CHECK (status IN ('registered', 'active', 'eliminated', 'winner')),
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_tournament_participant UNIQUE (tournament_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_tournament_participants_tourn ON public.tournament_participants(tournament_id);

-- ============================================================================
-- 7. TOURNAMENT MATCHES
-- Individual matches within a tournament bracket.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tournament_matches (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id   UUID NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
    round_number    INT NOT NULL DEFAULT 1,
    match_number    INT NOT NULL DEFAULT 1,
    battle_room_id  UUID REFERENCES public.battle_rooms(id) ON DELETE SET NULL,
    player1_id      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    player2_id      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    winner_id       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'active', 'completed', 'bye')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tournament_matches_tourn ON public.tournament_matches(tournament_id);

-- ============================================================================
-- 8. INVITATIONS
-- Single-use or multi-use student entry codes issued by admins.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.invitations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            TEXT NOT NULL UNIQUE,
    email           TEXT,
    role            TEXT NOT NULL DEFAULT 'student'
                    CHECK (role IN ('student', 'moderator', 'admin')),
    uses_remaining  INT NOT NULL DEFAULT 1,
    expires_at      TIMESTAMPTZ,
    created_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    used_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invitations_code ON public.invitations(code);

