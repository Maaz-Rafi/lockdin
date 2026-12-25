-- 1. AI Tutor is part of Premium. Everyone else gets one free lesson: the first topic of one chapter they pick.
-- 2. Admin reminders: prepaid balances (OpenAI, DeepInfra) and dated bills (domain renewal and any other).
-- Run after 20261229000001_tutor_two_voices.sql. Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.tutor_free_lessons (
  student_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  -- Prepaid AI companies. The site knows what it spends there, so it can work out what is left.
  service text UNIQUE CHECK (service IN ('openai','deepinfra')),
  balance_usd numeric CHECK (balance_usd >= 0),
  balance_at timestamptz,
  warn_inr numeric NOT NULL DEFAULT 200 CHECK (warn_inr >= 0),
  -- Dated bills.
  amount_inr numeric CHECK (amount_inr >= 0),
  due_on date,
  repeats text NOT NULL DEFAULT 'once' CHECK (repeats IN ('once','monthly','yearly')),
  remind_days integer NOT NULL DEFAULT 7 CHECK (remind_days BETWEEN 0 AND 90),
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.admin_bills(name, service) VALUES ('OpenAI','openai'), ('DeepInfra','deepinfra') ON CONFLICT (service) DO NOTHING;
INSERT INTO public.admin_bills(name, repeats, remind_days)
SELECT 'Domain renewal (tapmi-lockd.in)', 'yearly', 30
WHERE NOT EXISTS (SELECT FROM public.admin_bills WHERE service IS NULL);

-- Live student count. Part of 20261215000002; repeated here in case that one never ran.
CREATE TABLE IF NOT EXISTS public.student_presence_sessions (
  presence_key text PRIMARY KEY,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tutor_free_lessons','admin_bills','student_presence_sessions'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_server_only', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)', t || '_server_only', t);
  END LOOP;
END $$;

-- Every bill, with what is left of each prepaid balance: the balance Admin typed in, less what the site has spent since.
CREATE OR REPLACE FUNCTION public.admin_bill_list() RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH rate AS (SELECT coalesce((settings->>'fx')::numeric, 90) AS fx FROM public.ai_gateway_config WHERE singleton),
  calls AS (
    SELECT b.id,
      sum(a.standard_usd) FILTER (WHERE a.created_at>=b.balance_at) AS spent,
      sum(a.standard_usd) FILTER (WHERE a.created_at>=now()-interval '7 days') AS week,
      max(a.created_at) FILTER (WHERE a.status='success') AS worked,
      max(a.created_at) FILTER (WHERE a.http_status IN (402,429) AND a.created_at>now()-interval '1 day') AS refused
    FROM public.admin_bills b JOIN public.ai_gateway_attempts a
      ON a.dispatched_at IS NOT NULL AND a.model LIKE CASE b.service WHEN 'openai' THEN 'gpt-%' ELSE 'kokoro%' END
    WHERE b.service IS NOT NULL AND a.created_at>=least(coalesce(b.balance_at,now()),now()-interval '7 days')
    GROUP BY b.id)
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id,'name',b.name,'service',b.service,'balanceUsd',b.balance_usd,'balanceAt',b.balance_at,'warnInr',b.warn_inr,
    'leftInr',round((b.balance_usd-coalesce(c.spent,0))*r.fx,2),
    'perDayInr',round(coalesce(c.week,0)*r.fx/7,2),
    'refused',coalesce(c.refused>coalesce(c.worked,'-infinity') AND c.refused>coalesce(b.balance_at,'-infinity'),false),
    'amountInr',b.amount_inr,'dueOn',b.due_on,'repeats',b.repeats,'remindDays',b.remind_days
  ) ORDER BY b.service DESC NULLS LAST, b.due_on NULLS LAST, b.name),'[]')
  FROM public.admin_bills b CROSS JOIN rate r LEFT JOIN calls c ON c.id=b.id
$$;
REVOKE ALL ON FUNCTION public.admin_bill_list() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_bill_list() TO service_role;
