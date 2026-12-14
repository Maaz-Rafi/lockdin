-- Private cache bucket for personalized server-watermarked PDFs (never public)
INSERT INTO storage.buckets (id, name, public)
VALUES ('learning-watermarked', 'learning-watermarked', false)
ON CONFLICT (id) DO NOTHING;

-- Backfill verification ledger for existing PDFs (preserves clean originals)
CREATE TABLE IF NOT EXISTS public.watermark_backfill_status (
  source_key text PRIMARY KEY,
  bucket text NOT NULL,
  object_path text NOT NULL,
  checksum text NOT NULL,
  page_count integer,
  file_size integer,
  status text NOT NULL CHECK (status IN ('pending', 'verified', 'failed')),
  error_code text,
  verified_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS watermark_backfill_status_idx
  ON public.watermark_backfill_status (status, updated_at DESC);

ALTER TABLE public.watermark_backfill_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.watermark_backfill_status FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.watermark_backfill_status TO service_role;
CREATE POLICY watermark_backfill_no_client_access
  ON public.watermark_backfill_status
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);
