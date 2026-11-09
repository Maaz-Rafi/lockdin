-- ============================================================================
-- LOCKD.IN Doubt Forum Schema Migration
-- File: 00003_doubt_schema.sql
-- Description: Peer-to-peer doubt resolution system with posts, answers,
--              voting, and moderation reports.
-- ============================================================================

-- ============================================================================
-- 1. DOUBT POSTS
-- Questions posted by students seeking help on academic topics.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.doubt_posts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id          UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
    topic_id            UUID REFERENCES public.topics(id) ON DELETE SET NULL,
    title               TEXT NOT NULL,
    content             TEXT NOT NULL,
    tags                TEXT[] DEFAULT '{}',
    status              TEXT NOT NULL DEFAULT 'open'
                        CHECK (status IN ('open', 'resolved', 'closed', 'flagged')),
    is_anonymous        BOOLEAN NOT NULL DEFAULT FALSE,
    author_id           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    accepted_answer_id  UUID,  -- FK added after doubt_answers is created
    view_count          INT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_doubt_posts_subject ON public.doubt_posts(subject_id);
CREATE INDEX IF NOT EXISTS idx_doubt_posts_topic ON public.doubt_posts(topic_id);
CREATE INDEX IF NOT EXISTS idx_doubt_posts_author ON public.doubt_posts(author_id);
CREATE INDEX IF NOT EXISTS idx_doubt_posts_status ON public.doubt_posts(status);
CREATE INDEX IF NOT EXISTS idx_doubt_posts_tags ON public.doubt_posts USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_doubt_posts_created ON public.doubt_posts(created_at DESC);

COMMENT ON TABLE public.doubt_posts IS 'Student-posted academic questions. Supports anonymous posting, tagging by subject/topic, and accepted-answer resolution.';

-- ============================================================================
-- 2. DOUBT ANSWERS
-- Answers to doubt posts, submitted by peers or moderators.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.doubt_answers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id         UUID NOT NULL REFERENCES public.doubt_posts(id) ON DELETE CASCADE,
    content         TEXT NOT NULL,
    author_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    is_accepted     BOOLEAN NOT NULL DEFAULT FALSE,
    vote_count      INT NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'visible'
                    CHECK (status IN ('visible', 'hidden', 'flagged')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_doubt_answers_post ON public.doubt_answers(post_id);
CREATE INDEX IF NOT EXISTS idx_doubt_answers_author ON public.doubt_answers(author_id);
CREATE INDEX IF NOT EXISTS idx_doubt_answers_status ON public.doubt_answers(status);
CREATE INDEX IF NOT EXISTS idx_doubt_answers_accepted ON public.doubt_answers(is_accepted) WHERE is_accepted = TRUE;

COMMENT ON TABLE public.doubt_answers IS 'Answers to student doubt posts. Community voting and author acceptance determine the best answer.';

-- Now add the FK from doubt_posts.accepted_answer_id → doubt_answers.id
ALTER TABLE public.doubt_posts
    ADD CONSTRAINT fk_doubt_posts_accepted_answer
    FOREIGN KEY (accepted_answer_id)
    REFERENCES public.doubt_answers(id)
    ON DELETE SET NULL;

-- ============================================================================
-- 3. DOUBT VOTES
-- Up/down votes on answers for community-driven quality ranking.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.doubt_votes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    answer_id       UUID NOT NULL REFERENCES public.doubt_answers(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    vote_type       TEXT NOT NULL
                    CHECK (vote_type IN ('up', 'down')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(answer_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_doubt_votes_answer ON public.doubt_votes(answer_id);
CREATE INDEX IF NOT EXISTS idx_doubt_votes_user ON public.doubt_votes(user_id);

COMMENT ON TABLE public.doubt_votes IS 'Up/down votes on doubt answers. Each user may cast one vote per answer; changing vote type replaces the previous vote.';

-- ============================================================================
-- 4. DOUBT REPORTS
-- Moderation reports for posts or answers.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.doubt_reports (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reportable_type     TEXT NOT NULL
                        CHECK (reportable_type IN ('post', 'answer')),
    reportable_id       UUID NOT NULL,
    reported_by         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reason              TEXT NOT NULL,
    status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'resolved', 'dismissed')),
    resolved_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_doubt_reports_type_id ON public.doubt_reports(reportable_type, reportable_id);
CREATE INDEX IF NOT EXISTS idx_doubt_reports_status ON public.doubt_reports(status);
CREATE INDEX IF NOT EXISTS idx_doubt_reports_reported_by ON public.doubt_reports(reported_by);

COMMENT ON TABLE public.doubt_reports IS 'Moderation reports for doubt posts and answers. Polymorphic via reportable_type/reportable_id. Admins resolve or dismiss.';
