-- consume_feature_entitlement_v2 failed on every call ("column reference usage_kind is ambiguous"):
-- its output columns share names with feature_usage_ledger columns. The app only kept working while
-- the Launch Pass campaign was active, because that path has a fallback. Same function, with column
-- names winning over the output names.

CREATE OR REPLACE FUNCTION public.consume_feature_entitlement_v2(
  p_user uuid,
  p_feature text,
  p_request_id text,
  p_use_trial boolean,
  p_use_monthly_free boolean,
  p_daily_limit integer,
  p_trial_limit integer,
  p_monthly_free_limit integer,
  p_usage_date_ist date DEFAULT NULL
)
RETURNS TABLE (
  allowed boolean,
  reason text,
  usage_kind text,
  daily_used integer,
  trial_used integer,
  monthly_used integer,
  deduplicated boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  v_existing public.feature_usage_ledger%ROWTYPE;
  v_ist_today date := coalesce(p_usage_date_ist, (now() AT TIME ZONE 'Asia/Kolkata')::date);
  v_month_start date := date_trunc('month', coalesce(p_usage_date_ist, (now() AT TIME ZONE 'Asia/Kolkata')::date))::date;
  v_month_end date := (date_trunc('month', coalesce(p_usage_date_ist, (now() AT TIME ZONE 'Asia/Kolkata')::date)) + interval '1 month')::date;
  v_daily integer := 0;
  v_trial integer := 0;
  v_monthly integer := 0;
  v_kind text := CASE
    WHEN p_use_monthly_free THEN 'monthly_free'
    WHEN p_use_trial THEN 'free_trial'
    ELSE 'daily'
  END;
BEGIN
  IF p_user IS NULL OR p_feature IS NULL OR char_length(coalesce(p_request_id, '')) = 0 THEN
    RETURN QUERY SELECT false, 'invalid_request'::text, v_kind, 0, 0, 0, false;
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
    AND usage_date_ist = v_ist_today AND usage_kind = 'daily';

  SELECT count(*)::integer INTO v_trial
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature
    AND usage_kind = 'free_trial';

  SELECT count(*)::integer INTO v_monthly
  FROM public.feature_usage_ledger
  WHERE user_id = p_user AND feature_key = p_feature
    AND usage_kind = 'monthly_free'
    AND usage_date_ist >= v_month_start
    AND usage_date_ist < v_month_end;

  IF v_existing.id IS NOT NULL THEN
    RETURN QUERY SELECT true, 'allowed'::text, v_existing.usage_kind, v_daily, v_trial, v_monthly, true;
    RETURN;
  END IF;

  IF p_use_monthly_free THEN
    IF p_monthly_free_limit IS NULL OR p_monthly_free_limit <= 0 OR v_monthly >= p_monthly_free_limit THEN
      RETURN QUERY SELECT false, 'monthly_free_exhausted'::text, 'monthly_free'::text, v_daily, v_trial, v_monthly, false;
      RETURN;
    END IF;
  ELSIF p_use_trial THEN
    IF p_trial_limit IS NULL OR p_trial_limit <= 0 OR v_trial >= p_trial_limit THEN
      RETURN QUERY SELECT false, 'trial_exhausted'::text, 'free_trial'::text, v_daily, v_trial, v_monthly, false;
      RETURN;
    END IF;
  END IF;

  IF p_daily_limit IS NOT NULL AND NOT p_use_monthly_free AND NOT p_use_trial AND v_daily >= p_daily_limit THEN
    RETURN QUERY SELECT false, 'daily_limit_reached'::text, v_kind, v_daily, v_trial, v_monthly, false;
    RETURN;
  END IF;

  INSERT INTO public.feature_usage_ledger (
    user_id, feature_key, usage_date_ist, request_id, usage_kind, credits_used
  ) VALUES (
    p_user, p_feature, v_ist_today, p_request_id, v_kind, 1
  );

  IF p_use_monthly_free THEN
    v_monthly := v_monthly + 1;
  ELSIF p_use_trial THEN
    v_trial := v_trial + 1;
  ELSE
    v_daily := v_daily + 1;
  END IF;

  RETURN QUERY SELECT true, 'allowed'::text, v_kind, v_daily, v_trial, v_monthly, false;
END;
$$;

-- The older version had the same fault.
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
#variable_conflict use_column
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

  -- Check v_existing.id IS NOT NULL (NOT PostgreSQL FOUND, which gets overwritten by SELECT count(*))
  IF v_existing.id IS NOT NULL THEN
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
