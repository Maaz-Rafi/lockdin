-- ============================================================================
-- LOCKD.IN Content Schema Migration
-- File: 00002_content_schema.sql
-- Description: Study resources, prompt templates, rescue kits, topper advice,
--              and offline packs for the academic companion platform.
-- ============================================================================

-- ============================================================================
-- 1. RESOURCES
-- Uploaded study materials (PDFs, presentations, notes, past papers, etc.)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.resources (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id              UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    unit_id                 UUID REFERENCES public.units(id) ON DELETE SET NULL,
    title                   TEXT NOT NULL,
    description             TEXT,
    file_path               TEXT NOT NULL,
    file_name               TEXT NOT NULL,
    file_type               TEXT NOT NULL,
    file_size               BIGINT NOT NULL DEFAULT 0,
    resource_type           TEXT NOT NULL
                            CHECK (resource_type IN (
                                'notes', 'presentation', 'pdf', 'study_guide',
                                'formula_sheet', 'past_paper', 'reference_link',
                                'supplementary'
                            )),
    source_attribution      TEXT,
    distribution_permission TEXT NOT NULL DEFAULT 'internal',
    tags                    TEXT[] DEFAULT '{}',
    download_count          INT NOT NULL DEFAULT 0,
    status                  TEXT NOT NULL DEFAULT 'draft'
                            CHECK (status IN ('draft', 'published', 'archived')),
    uploaded_by             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_resources_subject ON public.resources(subject_id);
CREATE INDEX IF NOT EXISTS idx_resources_unit ON public.resources(unit_id);
CREATE INDEX IF NOT EXISTS idx_resources_type ON public.resources(resource_type);
CREATE INDEX IF NOT EXISTS idx_resources_status ON public.resources(status);
CREATE INDEX IF NOT EXISTS idx_resources_uploaded_by ON public.resources(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_resources_tags ON public.resources USING GIN(tags);

COMMENT ON TABLE public.resources IS 'Study materials uploaded by admins/moderators. Supports multiple file types with source attribution and download tracking.';

-- ============================================================================
-- 2. RESOURCE REPORTS
-- User-submitted reports for problematic resources.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.resource_reports (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    resource_id     UUID NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
    reported_by     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reason          TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'resolved', 'dismissed')),
    resolved_by     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_resource_reports_resource ON public.resource_reports(resource_id);
CREATE INDEX IF NOT EXISTS idx_resource_reports_status ON public.resource_reports(status);
CREATE INDEX IF NOT EXISTS idx_resource_reports_reported_by ON public.resource_reports(reported_by);

COMMENT ON TABLE public.resource_reports IS 'User-submitted reports flagging resources for quality, copyright, or accuracy issues. Admins resolve or dismiss reports.';

-- ============================================================================
-- 3. PROMPT TEMPLATES
-- Curated AI prompt templates for different study scenarios.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.prompt_templates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id      UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
    topic_id        UUID REFERENCES public.topics(id) ON DELETE SET NULL,
    title           TEXT NOT NULL,
    content         TEXT NOT NULL,
    category        TEXT NOT NULL
                    CHECK (category IN (
                        'explanation', 'notes', 'revision', 'five_mark',
                        'ten_mark', 'flashcards', 'practice', 'formula',
                        'case_study', 'doubt', 'last_minute'
                    )),
    target_tool     TEXT,
    tags            TEXT[] DEFAULT '{}',
    is_featured     BOOLEAN NOT NULL DEFAULT FALSE,
    status          TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'published', 'archived')),
    created_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prompt_templates_subject ON public.prompt_templates(subject_id);
CREATE INDEX IF NOT EXISTS idx_prompt_templates_topic ON public.prompt_templates(topic_id);
CREATE INDEX IF NOT EXISTS idx_prompt_templates_category ON public.prompt_templates(category);
CREATE INDEX IF NOT EXISTS idx_prompt_templates_status ON public.prompt_templates(status);
CREATE INDEX IF NOT EXISTS idx_prompt_templates_featured ON public.prompt_templates(is_featured) WHERE is_featured = TRUE;
CREATE INDEX IF NOT EXISTS idx_prompt_templates_tags ON public.prompt_templates USING GIN(tags);

COMMENT ON TABLE public.prompt_templates IS 'Curated AI prompt templates organized by subject, category, and study scenario. Featured prompts appear prominently in the AI tools section.';

-- ============================================================================
-- 4. RESCUE KITS
-- Quick-revision bundles for last-minute exam preparation.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rescue_kits (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id      UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    description     TEXT,
    is_featured     BOOLEAN NOT NULL DEFAULT FALSE,
    status          TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'published', 'archived')),
    sort_order      INT NOT NULL DEFAULT 0,
    created_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rescue_kits_subject ON public.rescue_kits(subject_id);
CREATE INDEX IF NOT EXISTS idx_rescue_kits_status ON public.rescue_kits(status);
CREATE INDEX IF NOT EXISTS idx_rescue_kits_featured ON public.rescue_kits(is_featured) WHERE is_featured = TRUE;

COMMENT ON TABLE public.rescue_kits IS 'Curated last-minute revision bundles per subject. Each kit contains ordered items covering key concepts, formulas, and practice questions.';

-- ============================================================================
-- 5. RESCUE KIT ITEMS
-- Individual items within a rescue kit.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.rescue_kit_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rescue_kit_id   UUID NOT NULL REFERENCES public.rescue_kits(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    content         TEXT NOT NULL,
    item_type       TEXT NOT NULL
                    CHECK (item_type IN (
                        'summary', 'definition', 'formula',
                        'concept', 'practice', 'checklist'
                    )),
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rescue_kit_items_kit ON public.rescue_kit_items(rescue_kit_id);
CREATE INDEX IF NOT EXISTS idx_rescue_kit_items_type ON public.rescue_kit_items(item_type);

COMMENT ON TABLE public.rescue_kit_items IS 'Individual content items within a rescue kit. Types include summaries, definitions, formulas, concepts, practice questions, and checklists.';

-- ============================================================================
-- 6. TOPPER ADVICE
-- Advice and tips from past top-performing students.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.topper_advice (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id              UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
    contributor_name        TEXT NOT NULL,
    contributor_batch       TEXT NOT NULL,
    contributor_pseudonym   TEXT,
    title                   TEXT NOT NULL,
    content                 TEXT NOT NULL,
    advice_type             TEXT NOT NULL
                            CHECK (advice_type IN (
                                'general', 'subject', 'revision',
                                'mistakes', 'interview'
                            )),
    video_url               TEXT,
    is_featured             BOOLEAN NOT NULL DEFAULT FALSE,
    status                  TEXT NOT NULL DEFAULT 'draft'
                            CHECK (status IN ('draft', 'pending_review', 'published', 'archived')),
    submitted_by            UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_by             UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_topper_advice_subject ON public.topper_advice(subject_id);
CREATE INDEX IF NOT EXISTS idx_topper_advice_type ON public.topper_advice(advice_type);
CREATE INDEX IF NOT EXISTS idx_topper_advice_status ON public.topper_advice(status);
CREATE INDEX IF NOT EXISTS idx_topper_advice_featured ON public.topper_advice(is_featured) WHERE is_featured = TRUE;

COMMENT ON TABLE public.topper_advice IS 'Peer advice from past top-performing students. Includes general study tips, subject-specific strategies, and interview guidance.';

-- ============================================================================
-- 7. OFFLINE PACKS
-- Downloadable content bundles for offline study access.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.offline_packs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id      UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
    title           TEXT NOT NULL,
    description     TEXT,
    version         TEXT NOT NULL DEFAULT '1.0',
    status          TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'published', 'archived')),
    pack_data       JSONB NOT NULL DEFAULT '[]'::jsonb,
    download_count  INT NOT NULL DEFAULT 0,
    created_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_offline_packs_subject ON public.offline_packs(subject_id);
CREATE INDEX IF NOT EXISTS idx_offline_packs_status ON public.offline_packs(status);

COMMENT ON TABLE public.offline_packs IS 'Downloadable study content bundles for offline access. pack_data contains a JSON array of resource IDs and metadata included in the pack.';
