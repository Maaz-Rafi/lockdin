-- Live student presence session heartbeats (server-only; never exposes individual identities to students)
CREATE TABLE IF NOT EXISTS public.student_presence_sessions (
  presence_key text PRIMARY KEY,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS student_presence_active_seen_idx
  ON public.student_presence_sessions (is_active, last_seen_at DESC);

ALTER TABLE public.student_presence_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_presence_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.student_presence_sessions TO service_role;
CREATE POLICY student_presence_sessions_no_client_access
  ON public.student_presence_sessions
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Aggregate-only historical presence snapshots (zero student identities)
CREATE TABLE IF NOT EXISTS public.presence_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_at timestamptz NOT NULL DEFAULT now(),
  active_count integer NOT NULL CHECK (active_count >= 0),
  source text NOT NULL DEFAULT 'worker_collector'
    CHECK (source IN ('worker_collector', 'pg_cron', 'manual'))
);

CREATE INDEX IF NOT EXISTS presence_snapshots_at_idx
  ON public.presence_snapshots (snapshot_at DESC);

ALTER TABLE public.presence_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.presence_snapshots FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.presence_snapshots TO service_role;
CREATE POLICY presence_snapshots_no_client_access
  ON public.presence_snapshots
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- Eligibility function for Realtime private channel presence:students
-- Approved students with verified Google email only; excludes admins, moderators, unapproved, and synthetic test accounts.
CREATE OR REPLACE FUNCTION lockdin_private.presence_eligible(p_student uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    JOIN auth.identities i ON i.user_id = u.id
    WHERE p.id = p_student
      AND p.status = 'approved'
      AND p.role = 'student'
      AND lower(p.email) NOT LIKE '%@example.com'
      AND lower(p.email) NOT LIKE 'test+%@%'
      AND lower(p.email) NOT LIKE '%@test.local'
      AND u.email_confirmed_at IS NOT NULL
      AND i.provider = 'google'
      AND i.identity_data->'email_verified' = 'true'::jsonb
      AND lower(i.identity_data->>'email') = lower(u.email)
  )
$$;

REVOKE ALL ON FUNCTION lockdin_private.presence_eligible(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.presence_eligible(uuid) TO authenticated, service_role;

-- Service-role-only aggregate snapshot capture RPC
CREATE OR REPLACE FUNCTION public.capture_presence_snapshot(p_source text DEFAULT 'worker_collector')
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
  v_source text := CASE WHEN p_source IN ('worker_collector', 'pg_cron', 'manual') THEN p_source ELSE 'worker_collector' END;
BEGIN
  DELETE FROM public.student_presence_sessions
  WHERE last_seen_at < now() - interval '24 hours';

  SELECT count(*)::integer INTO v_count
  FROM public.student_presence_sessions
  WHERE is_active = true
    AND last_seen_at >= now() - interval '2 minutes';

  INSERT INTO public.presence_snapshots (active_count, source)
  VALUES (coalesce(v_count, 0), v_source);

  RETURN coalesce(v_count, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.capture_presence_snapshot(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.capture_presence_snapshot(text) TO service_role;

-- Scoped RLS policies on realtime.messages for private topic 'presence:students'
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'CREATE POLICY presence_receive ON realtime.messages FOR SELECT TO authenticated USING (realtime.topic() = ''presence:students'' AND extension = ''presence'' AND lockdin_private.presence_eligible((SELECT auth.uid())))';
    EXECUTE 'CREATE POLICY presence_send ON realtime.messages FOR INSERT TO authenticated WITH CHECK (realtime.topic() = ''presence:students'' AND extension = ''presence'' AND lockdin_private.presence_eligible((SELECT auth.uid())))';
    EXECUTE 'CREATE POLICY presence_anon_guard ON realtime.messages AS RESTRICTIVE FOR SELECT TO anon USING (coalesce(realtime.topic(), '''') <> ''presence:students'')';
    EXECUTE 'CREATE POLICY presence_receive_guard ON realtime.messages AS RESTRICTIVE FOR SELECT TO authenticated USING (coalesce(realtime.topic(), '''') <> ''presence:students'' OR (extension = ''presence'' AND lockdin_private.presence_eligible((SELECT auth.uid()))))';
    EXECUTE 'CREATE POLICY presence_publish_guard ON realtime.messages AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (coalesce(realtime.topic(), '''') <> ''presence:students'' OR (extension = ''presence'' AND lockdin_private.presence_eligible((SELECT auth.uid()))))';
  END IF;
END $$;

-- Optional Supabase pg_cron schedule if pg_cron extension is enabled in the project:
-- SELECT cron.schedule('lockdin-presence-snapshot-5m', '*/5 * * * *', $$SELECT public.capture_presence_snapshot('pg_cron');$$);
