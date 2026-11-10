-- ============================================================================
-- LOCKD.IN Core Schema Migration
-- File: 00001_core_schema.sql
-- Description: Core tables for user profiles, subjects, curriculum structure,
--              progress tracking, announcements, bookmarks, and system settings.
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. PROFILES
-- Extends Supabase auth.users with app-specific user data.
-- ============================================================================
COMMENT ON TABLE public.profiles IS 'User profiles extending auth.users. Stores role, approval status, semester, and display information for LOCKD.IN students, moderators, and admins.';

CREATE TABLE IF NOT EXISTS public.profiles (
    id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email           TEXT NOT NULL,
    full_name       TEXT,
    nickname        TEXT,
    avatar_url      TEXT,
    semester        INT NOT NULL DEFAULT 1,
    role            TEXT NOT NULL DEFAULT 'student'
                    CHECK (role IN ('student', 'moderator', 'admin')),
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'suspended', 'banned')),
    onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
    is_public       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);
CREATE INDEX IF NOT EXISTS idx_profiles_semester ON public.profiles(semester);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

COMMENT ON TABLE public.profiles IS 'User profiles extending auth.users. Stores role, approval status, semester, and display information for LOCKD.IN students, moderators, and admins.';

-- ============================================================================
-- 2. SUBJECTS
-- Academic subjects offered in the BBA programme.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.subjects (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            TEXT NOT NULL,
    code            TEXT NOT NULL,
    slug            TEXT NOT NULL UNIQUE,
    semester        INT NOT NULL,
    description     TEXT,
    status          TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'published', 'archived')),
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subjects_semester ON public.subjects(semester);
CREATE INDEX IF NOT EXISTS idx_subjects_status ON public.subjects(status);
CREATE INDEX IF NOT EXISTS idx_subjects_sort_order ON public.subjects(sort_order);

COMMENT ON TABLE public.subjects IS 'Academic subjects in the BBA curriculum. Each subject belongs to a semester and has a unique slug for URL routing.';

-- ============================================================================
-- 3. UNITS
-- Units within a subject (e.g., Unit 1: Introduction to Accounting).
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.units (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id      UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    unit_number     INT NOT NULL,
    description     TEXT,
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_units_subject_id ON public.units(subject_id);
CREATE INDEX IF NOT EXISTS idx_units_sort_order ON public.units(sort_order);

COMMENT ON TABLE public.units IS 'Curriculum units within a subject. Each unit contains multiple topics and is ordered by unit_number.';

-- ============================================================================
-- 4. TOPICS
-- Individual topics within a unit.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.topics (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id         UUID NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    description     TEXT,
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_topics_unit_id ON public.topics(unit_id);
CREATE INDEX IF NOT EXISTS idx_topics_sort_order ON public.topics(sort_order);

COMMENT ON TABLE public.topics IS 'Granular topics within a unit. Topics are the finest level of curriculum hierarchy used for progress tracking and content tagging.';

-- ============================================================================
-- 5. STUDENT TOPIC PROGRESS
-- Tracks which topics a student has completed.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.student_topic_progress (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    topic_id        UUID NOT NULL REFERENCES public.topics(id) ON DELETE CASCADE,
    completed       BOOLEAN NOT NULL DEFAULT FALSE,
    completed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(student_id, topic_id)
);

CREATE INDEX IF NOT EXISTS idx_student_topic_progress_student ON public.student_topic_progress(student_id);
CREATE INDEX IF NOT EXISTS idx_student_topic_progress_topic ON public.student_topic_progress(topic_id);

COMMENT ON TABLE public.student_topic_progress IS 'Per-student completion tracking for individual topics. Used to calculate subject and overall progress percentages.';

-- ============================================================================
-- 6. ANNOUNCEMENTS
-- System-wide announcements from admins/moderators.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.announcements (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title           TEXT NOT NULL,
    content         TEXT NOT NULL,
    priority        TEXT NOT NULL DEFAULT 'normal'
                    CHECK (priority IN ('normal', 'important', 'urgent')),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    expires_at      TIMESTAMPTZ,
    created_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_announcements_is_active ON public.announcements(is_active);
CREATE INDEX IF NOT EXISTS idx_announcements_created_by ON public.announcements(created_by);
CREATE INDEX IF NOT EXISTS idx_announcements_expires_at ON public.announcements(expires_at);

COMMENT ON TABLE public.announcements IS 'Admin/moderator announcements displayed to students. Supports priority levels and optional expiry dates.';

-- ============================================================================
-- 7. BOOKMARKS
-- Polymorphic bookmarks – users can bookmark any entity type.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.bookmarks (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    bookmarkable_type   TEXT NOT NULL,
    bookmarkable_id     UUID NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(user_id, bookmarkable_type, bookmarkable_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user_id ON public.bookmarks(user_id);
CREATE INDEX IF NOT EXISTS idx_bookmarks_type_id ON public.bookmarks(bookmarkable_type, bookmarkable_id);

COMMENT ON TABLE public.bookmarks IS 'Polymorphic bookmarks allowing users to save any content type (resource, prompt, doubt post, etc.) for quick access.';

-- ============================================================================
-- 8. FEATURE SETTINGS
-- Key-value feature flags and configuration managed by admins.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.feature_settings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key             TEXT NOT NULL UNIQUE,
    value           JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.feature_settings IS 'Global feature flags and configuration values. Admins can toggle features and set app-wide parameters via JSONB values.';

-- ============================================================================
-- 9. ADMIN AUDIT LOGS
-- Immutable log of admin actions for accountability.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id        UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    action          TEXT NOT NULL,
    entity_type     TEXT NOT NULL,
    entity_id       UUID,
    details         JSONB,
    ip_address      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin ON public.admin_audit_logs(admin_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action ON public.admin_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_entity ON public.admin_audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs(created_at);

COMMENT ON TABLE public.admin_audit_logs IS 'Immutable audit trail of every admin action. Records who did what, to which entity, and when, including IP address and JSON details.';

-- ============================================================================
-- 10. AI USAGE LOGS
-- Tracks AI API consumption per user for cost monitoring.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    action          TEXT NOT NULL,
    model           TEXT NOT NULL,
    tokens_used     INT NOT NULL DEFAULT 0,
    cost_estimate   NUMERIC(10, 6) NOT NULL DEFAULT 0,
    metadata        JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_user ON public.ai_usage_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_action ON public.ai_usage_logs(action);
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_created ON public.ai_usage_logs(created_at);

COMMENT ON TABLE public.ai_usage_logs IS 'Per-user AI API usage tracking. Records model, token count, and estimated cost for every AI interaction for budget monitoring.';
