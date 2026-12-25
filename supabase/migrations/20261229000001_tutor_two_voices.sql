-- AI Tutor: two voices. Google's free monthly characters first, then DeepInfra, then captions only.
--  * Google never goes past googleChars a month (950,000: a safety gap below its free 1,000,000).
--  * Doubts may use at most googleDoubtChars of that, so chapters always have the rest.
--  * One chapter keeps one voice, which is why the voice is written on its topics.
-- Run after 20261228000001_ai_tutor.sql. Safe to run more than once.

ALTER TABLE public.tutor_topics ADD COLUMN IF NOT EXISTS voice text CHECK (voice IN ('google','puck'));
ALTER TABLE public.tutor_doubts ADD COLUMN IF NOT EXISTS voice text CHECK (voice IN ('google','puck'));
ALTER TABLE public.tutor_chapters
  ADD COLUMN IF NOT EXISTS voice_job uuid,
  ADD COLUMN IF NOT EXISTS voice_beat_at timestamptz,
  ADD COLUMN IF NOT EXISTS voice_done integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS voice_total integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS voice_note text NOT NULL DEFAULT '' CHECK (char_length(voice_note) <= 300);

-- Characters sent to Google, by Google's own billing month (Pacific time).
CREATE TABLE IF NOT EXISTS public.tutor_google_voice (
  month date PRIMARY KEY,
  chapter_chars bigint NOT NULL DEFAULT 0 CHECK (chapter_chars >= 0),
  doubt_chars bigint NOT NULL DEFAULT 0 CHECK (doubt_chars >= 0)
);
ALTER TABLE public.tutor_google_voice ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tutor_google_voice FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.tutor_google_voice TO service_role;
DROP POLICY IF EXISTS tutor_google_voice_server_only ON public.tutor_google_voice;
CREATE POLICY tutor_google_voice_server_only ON public.tutor_google_voice FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION lockdin_private.tutor_google_limits(OUT total bigint, OUT doubts bigint)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT least(greatest(coalesce((settings->'paidControls'->>'googleChars')::bigint,950000),0),950000),
         greatest(coalesce((settings->'paidControls'->>'googleDoubtChars')::bigint,250000),0)
  FROM public.ai_gateway_config WHERE singleton
$$;

-- Books characters before they are sent. False means "no room": use the other voice.
-- A negative number gives back characters that Google never spoke.
CREATE OR REPLACE FUNCTION public.tutor_google_book(p_use text, p_chars integer) RETURNS boolean
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE this_month date := date_trunc('month', now() AT TIME ZONE 'America/Los_Angeles')::date;
  lim record; spent public.tutor_google_voice;
BEGIN
 IF p_use IS NULL OR p_use NOT IN ('chapter','doubt') OR p_chars IS NULL THEN RETURN false; END IF;
 INSERT INTO public.tutor_google_voice(month) VALUES (this_month) ON CONFLICT DO NOTHING;
 SELECT * INTO spent FROM public.tutor_google_voice WHERE month=this_month FOR UPDATE;
 SELECT * INTO lim FROM lockdin_private.tutor_google_limits();
 IF p_chars>0 AND (lim.total IS NULL OR spent.chapter_chars+spent.doubt_chars+p_chars>lim.total
   OR p_use='doubt' AND spent.doubt_chars+p_chars>lim.doubts) THEN RETURN false; END IF;
 UPDATE public.tutor_google_voice SET
   chapter_chars=greatest(0,chapter_chars+CASE WHEN p_use='chapter' THEN p_chars ELSE 0 END),
   doubt_chars=greatest(0,doubt_chars+CASE WHEN p_use='doubt' THEN p_chars ELSE 0 END)
 WHERE month=this_month;
 RETURN true;
END $$;

-- Characters a new doubt may still use this month.
CREATE OR REPLACE FUNCTION public.tutor_google_doubt_room() RETURNS bigint
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT greatest(0,least(l.doubts-coalesce(g.doubt_chars,0),l.total-coalesce(g.chapter_chars,0)-coalesce(g.doubt_chars,0)))
  FROM lockdin_private.tutor_google_limits() l
  LEFT JOIN public.tutor_google_voice g ON g.month=date_trunc('month', now() AT TIME ZONE 'America/Los_Angeles')::date
$$;

-- What both voices have used, for Admin.
CREATE OR REPLACE FUNCTION public.tutor_voice_usage() RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH m AS (SELECT date_trunc('month', now() AT TIME ZONE 'America/Los_Angeles') AS starts)
  SELECT jsonb_build_object(
    'chapterChars',coalesce(g.chapter_chars,0),'doubtChars',coalesce(g.doubt_chars,0),
    'limit',l.total,'doubtLimit',l.doubts,
    'resetAt',(m.starts+interval '1 month') AT TIME ZONE 'America/Los_Angeles',
    'creditUsd',coalesce((c.settings->'paidControls'->>'voiceCreditUsd')::numeric,0),
    'puckInr',coalesce(p.month_inr,0),'puckUsdEver',coalesce(p.usd,0))
  FROM m CROSS JOIN lockdin_private.tutor_google_limits() l
  JOIN public.ai_gateway_config c ON c.singleton
  LEFT JOIN public.tutor_google_voice g ON g.month=m.starts::date
  LEFT JOIN LATERAL (
    SELECT sum(a.standard_inr) FILTER (WHERE a.created_at>=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata') AS month_inr,
      sum(a.standard_usd) AS usd
    FROM public.ai_gateway_attempts a WHERE a.model='kokoro-82m' AND a.dispatched_at IS NOT NULL) p ON true
$$;

-- One recording per chapter at a time. One that stopped reporting for 2 minutes can be taken over.
CREATE OR REPLACE FUNCTION public.tutor_claim_voice(p_unit uuid, p_job uuid) RETURNS boolean
LANGUAGE sql SET search_path='' AS $$
  WITH claimed AS (
    UPDATE public.tutor_chapters SET voice_job=p_job, voice_beat_at=now(), voice_done=0, voice_total=0, voice_note='', updated_at=now()
    WHERE unit_id=p_unit AND (voice_job IS NULL OR voice_beat_at IS NULL OR voice_beat_at<now()-interval '2 minutes')
    RETURNING 1)
  SELECT EXISTS(SELECT FROM claimed)
$$;

REVOKE ALL ON FUNCTION public.tutor_google_book(text,integer), public.tutor_voice_usage(), public.tutor_google_doubt_room(), public.tutor_claim_voice(uuid,uuid),
  lockdin_private.tutor_google_limits() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tutor_google_book(text,integer), public.tutor_voice_usage(), public.tutor_google_doubt_room(), public.tutor_claim_voice(uuid,uuid),
  lockdin_private.tutor_google_limits() TO service_role;
