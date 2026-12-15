-- Guide Mode core configuration, profile mode preference, entitlements, persona history, and nudge caps

-- 1. Student profile mode preference (nullable: NULL follows rollout date rule)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS preferred_mode text
  CHECK (preferred_mode IN ('guide', 'classic'));

GRANT UPDATE (nickname, is_public, theme_preference, preferred_mode)
  ON public.profiles TO authenticated;

-- 2. Global Guide Mode configuration (admin-managed singleton; disabled by default in production)
CREATE TABLE IF NOT EXISTS public.guide_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  rollout_at timestamptz NOT NULL DEFAULT now(),
  motion_default text NOT NULL DEFAULT 'full'
    CHECK (motion_default IN ('full', 'reduced', 'off')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

INSERT INTO public.guide_settings (singleton, enabled, rollout_at, motion_default)
VALUES (true, false, now(), 'full')
ON CONFLICT (singleton) DO NOTHING;

ALTER TABLE public.guide_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guide_settings TO service_role;
CREATE POLICY guide_settings_no_client_access
  ON public.guide_settings FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

-- 3. Canonical single-source Feature Gates
CREATE TABLE IF NOT EXISTS public.feature_gates (
  feature_key text PRIMARY KEY CHECK (feature_key ~ '^[a-z0-9_]{2,64}$'),
  tier text NOT NULL DEFAULT 'free'
    CHECK (tier IN ('free', 'premium', 'launch_pass')),
  daily_limit integer CHECK (daily_limit IS NULL OR daily_limit >= 0),
  free_trial_credits integer NOT NULL DEFAULT 0 CHECK (free_trial_credits >= 0),
  enabled boolean NOT NULL DEFAULT true,
  title text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

INSERT INTO public.feature_gates (feature_key, tier, daily_limit, free_trial_credits, enabled, title, description)
VALUES
  ('guide_home', 'free', NULL, 0, true, 'Guide Mode workspace', 'Deterministic study roadmap, missions, and countdown.'),
  ('guide_roadmap', 'free', NULL, 0, true, 'Study roadmap & daily planner', 'Personalised exam-aware study schedule.'),
  ('guide_replan', 'free', 6, 0, true, 'Automatic schedule replanning', 'Adapt upcoming study blocks after missed work or quiz drops.'),
  ('guide_mindmap', 'free', NULL, 0, true, 'Interactive topic mindmap', 'Visual subject hierarchy, prerequisites, and mastery states.'),
  ('guide_mindmap_export', 'premium', 10, 2, true, 'Watermarked PNG mindmap export', 'High-resolution topic map download for revision.'),
  ('guide_chat', 'premium', 25, 3, true, 'Lockie AI study guide', 'Source-grounded conversational tutor with structured study cards.'),
  ('guide_diagnostic', 'free', 5, 0, true, 'Opt-in topic checkpoint', 'Quick diagnostic quiz to calibrate topic mastery.')
ON CONFLICT (feature_key) DO NOTHING;

ALTER TABLE public.feature_gates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feature_gates FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.feature_gates TO service_role;
CREATE POLICY feature_gates_no_client_access
  ON public.feature_gates FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

-- 4. Atomic idempotent usage / free-trial ledger
CREATE TABLE IF NOT EXISTS public.feature_usage_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  feature_key text NOT NULL REFERENCES public.feature_gates(feature_key) ON DELETE CASCADE,
  usage_date_ist date NOT NULL,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 160),
  usage_kind text NOT NULL CHECK (usage_kind IN ('daily', 'free_trial')),
  credits_used integer NOT NULL DEFAULT 1 CHECK (credits_used >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, feature_key, request_id)
);

CREATE INDEX IF NOT EXISTS feature_usage_ledger_daily_idx
  ON public.feature_usage_ledger (user_id, feature_key, usage_date_ist, usage_kind);

ALTER TABLE public.feature_usage_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feature_usage_ledger FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.feature_usage_ledger TO service_role;
CREATE POLICY feature_usage_ledger_no_client_access
  ON public.feature_usage_ledger FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.consume_feature_entitlement(
  p_user uuid,
  p_feature text,
  p_request_id text,
  p_use_trial boolean,
  p_daily_limit integer,
  p_trial_limit integer,
  p_usage_date_ist date
)
RETURNS TABLE (
  allowed boolean,
  reason text,
  usage_kind text,
  daily_used integer,
  trial_used integer,
  deduplicated boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing public.feature_usage_ledger%ROWTYPE;
  v_daily integer := 0;
  v_trial integer := 0;
  v_kind text := CASE WHEN p_use_trial THEN 'free_trial' ELSE 'daily' END;
BEGIN
  IF p_user IS NULL OR p_feature IS NULL OR char_length(coalesce(p_request_id, '')) = 0 THEN
    RETURN QUERY SELECT false, 'invalid_request'::text, v_kind, 0, 0, false;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_user::text || ':' || p_feature));

  SELECT * INTO v_existing
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature AND request_id = p_request_id
  LIMIT 1;

  SELECT count(*)::integer INTO v_daily
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature
    AND usage_date_ist = p_usage_date_ist AND usage_kind = 'daily';

  SELECT count(*)::integer INTO v_trial
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature
    AND usage_kind = 'free_trial';

  IF FOUND THEN
    RETURN QUERY SELECT true, 'allowed'::text, v_existing.usage_kind, v_daily, v_trial, true;
    RETURN;
  END IF;

  IF p_use_trial THEN
    IF p_trial_limit IS NULL OR p_trial_limit <= 0 OR v_trial >= p_trial_limit THEN
      RETURN QUERY SELECT false, 'trial_exhausted'::text, 'free_trial'::text, v_daily, v_trial, false;
      RETURN;
    END IF;
  END IF;

  IF p_daily_limit IS NOT NULL AND v_daily >= p_daily_limit THEN
    RETURN QUERY SELECT false, 'daily_limit_reached'::text, v_kind, v_daily, v_trial, false;
    RETURN;
  END IF;

  INSERT INTO public.feature_usage_ledger (
    user_id, feature_key, usage_date_ist, request_id, usage_kind, credits_used
  ) VALUES (
    p_user, p_feature, p_usage_date_ist, p_request_id, v_kind, 1
  );

  IF p_use_trial THEN
    v_trial := v_trial + 1;
  ELSE
    v_daily := v_daily + 1;
  END IF;

  RETURN QUERY SELECT true, 'allowed'::text, v_kind, v_daily, v_trial, false;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_feature_entitlement(uuid, text, text, boolean, integer, integer, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_feature_entitlement(uuid, text, text, boolean, integer, integer, date) TO service_role;

-- 5. Nudge cap telemetry (max 2/session, max 1/feature/24h, never repeat dismissed)
CREATE TABLE IF NOT EXISTS public.guide_nudge_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_key text NOT NULL CHECK (char_length(session_key) BETWEEN 1 AND 120),
  feature_key text NOT NULL CHECK (char_length(feature_key) BETWEEN 1 AND 64),
  event_type text NOT NULL CHECK (event_type IN ('shown', 'dismissed', 'clicked')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS guide_nudge_user_created_idx
  ON public.guide_nudge_events (user_id, created_at DESC);

ALTER TABLE public.guide_nudge_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_nudge_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.guide_nudge_events TO authenticated;
GRANT ALL ON public.guide_nudge_events TO service_role;
CREATE POLICY guide_nudge_own_read
  ON public.guide_nudge_events FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY guide_nudge_own_insert
  ON public.guide_nudge_events FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 6. Versioned Admin Lockie Persona Configuration (immutable history; rollback adds a new version)
CREATE TABLE IF NOT EXISTS public.guide_persona_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number integer NOT NULL,
  lockie_name text NOT NULL DEFAULT 'Lockie' CHECK (char_length(lockie_name) BETWEEN 1 AND 40),
  tone_dial text NOT NULL DEFAULT 'chill' CHECK (tone_dial IN ('chill', 'hype', 'strict')),
  emoji_level text NOT NULL DEFAULT 'light' CHECK (emoji_level IN ('none', 'light', 'expressive')),
  hinglish_enabled boolean NOT NULL DEFAULT false,
  greeting_template text NOT NULL DEFAULT 'Hey {name}! Ready to lock in on {subject}?',
  banned_phrases text[] NOT NULL DEFAULT ARRAY['pull an all-nighter', 'you are failing', 'guaranteed exam question'],
  style_instructions text NOT NULL DEFAULT 'Keep explanations concise, encouraging, grounded in TAPMI BBA sources, and action-focused.',
  is_active boolean NOT NULL DEFAULT false,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS guide_persona_single_active_idx
  ON public.guide_persona_versions (is_active) WHERE is_active;

INSERT INTO public.guide_persona_versions (
  version_number, lockie_name, tone_dial, emoji_level, hinglish_enabled,
  greeting_template, banned_phrases, style_instructions, is_active, created_by
)
SELECT
  1,
  'Lockie',
  'chill',
  'light',
  false,
  'Hey {name}! Let''s take one focused step toward your {exam} today.',
  ARRAY['pull an all-nighter', 'sleep is optional', 'guaranteed exam question'],
  'Keep replies crisp (2-4 sentences before a structured card), supportive, and strictly grounded in approved LOCKD.IN materials.',
  true,
  'system-seed'
WHERE NOT EXISTS (SELECT 1 FROM public.guide_persona_versions);

ALTER TABLE public.guide_persona_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guide_persona_versions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.guide_persona_versions TO service_role;
CREATE POLICY guide_persona_versions_no_client_access
  ON public.guide_persona_versions FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);
