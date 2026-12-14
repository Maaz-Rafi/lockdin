-- Central server-written activity log and non-technical admin analytics store
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'activity_feature') THEN
    CREATE TYPE public.activity_feature AS ENUM (
      'ai_study_companion',
      'quiz_arena',
      'battle_arena',
      'doubt_drop',
      'rescue_kit',
      'notes_vault_view',
      'notes_download',
      'community',
      'other'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'activity_status') THEN
    CREATE TYPE public.activity_status AS ENUM (
      'completed',
      'failed',
      'blocked_limit',
      'pending'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  feature public.activity_feature NOT NULL,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 80),
  status public.activity_status NOT NULL,
  summary text NOT NULL DEFAULT '' CHECK (char_length(summary) <= 120),
  cost_inr numeric(10, 4),
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
  correlation_id text CHECK (correlation_id IS NULL OR char_length(correlation_id) <= 160),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS activity_log_created_idx
  ON public.activity_log (created_at DESC);

CREATE INDEX IF NOT EXISTS activity_log_feature_created_idx
  ON public.activity_log (feature, created_at DESC);

CREATE INDEX IF NOT EXISTS activity_log_status_created_idx
  ON public.activity_log (status, created_at DESC);

CREATE INDEX IF NOT EXISTS activity_log_user_created_idx
  ON public.activity_log (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS activity_log_correlation_uidx
  ON public.activity_log (correlation_id)
  WHERE correlation_id IS NOT NULL;

ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activity_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.activity_log TO service_role;

-- Strict fail-closed policy: students and anonymous visitors cannot read, insert, update, or delete activity logs directly.
-- Server routes enforce trusted adminContext() before reading/exporting via service_role.
CREATE POLICY activity_log_no_client_access
  ON public.activity_log
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

COMMENT ON TABLE public.activity_log IS
  'Server-written platform activity telemetry for authorized admin analytics. Suggested retention: 180 days (aggregate metrics may be kept longer).';
