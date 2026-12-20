-- LOCKIE AI TUTOR ENGINE — PASS 1 COMPLETION, STAGE A
-- Safe, idempotent chapter_id backfill & retrieval health index.
-- NOTE: 20261224000001_pass1_topic_graph_and_context_integrity.sql is already applied — do NOT touch it.
-- Do NOT run remotely until approved.

-- 1. Add nullable chapter_id to public.document_chunks if absent
ALTER TABLE public.document_chunks
  ADD COLUMN IF NOT EXISTS chapter_id uuid;

-- 2. Backfill NULL chapter_id strictly from verified parent resource -> unit_id (never guess from filename)
UPDATE public.document_chunks dc
SET chapter_id = r.unit_id
FROM public.resources r
WHERE dc.resource_id = r.id
  AND dc.chapter_id IS NULL
  AND r.unit_id IS NOT NULL;

-- 3. Fast partial index for chapter-scoped retrieval health & queries
CREATE INDEX IF NOT EXISTS idx_document_chunks_chapter_resource
  ON public.document_chunks (chapter_id, resource_id)
  WHERE chapter_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_document_chunks_missing_chapter
  ON public.document_chunks (resource_id)
  WHERE chapter_id IS NULL;
