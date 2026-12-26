-- 1. A price for web searches, so AI Tutor lessons can look things up and every search is counted.
-- 2. What LOCKD.IN itself (Admin and shared lessons) used and paid for each month, apart from students.
-- Run after 20261230000001_paid_lessons_and_bills.sql. Safe to run more than once.

-- OpenAI bills $10 per 1000 searches. One search is booked as one "input token" of this model.
INSERT INTO public.ai_gateway_pricing(model,effective_at,input_rate,output_rate,cached_rate,source,verified_on) VALUES
  ('gpt-web-search','2026-12-01T00:00:00Z',10000,0,10000,'https://developers.openai.com/api/docs/pricing','2026-12-26')
ON CONFLICT (model,effective_at) DO NOTHING;

-- p_month: any day of the month wanted, Indian time. Gemini is left out: its key is free.
-- A student's calls carry their own id as owner, also after the account is deleted. Everything else is LOCKD.IN's.
CREATE OR REPLACE FUNCTION public.admin_ai_usage(p_month date) RETURNS jsonb
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH span AS (
    SELECT date_trunc('month',p_month::timestamp) AS starts
  ), calls AS (
    SELECT date_trunc('month',a.created_at AT TIME ZONE 'Asia/Kolkata') AS month, a.task, a.model, a.status, a.exact_usage, a.created_at,
      o.owner !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AS ours,
      coalesce(a.input_tokens,a.estimated_input,0)::bigint AS input,
      CASE WHEN a.exact_usage THEN coalesce(a.visible_tokens,0)+coalesce(a.thinking_tokens,0) ELSE a.estimated_output END::bigint AS output,
      coalesce(a.standard_inr,a.standard_usd*a.fx,0) AS inr
    FROM public.ai_gateway_attempts a JOIN public.ai_gateway_operations o ON o.id=a.operation_id CROSS JOIN span
    WHERE a.dispatched_at IS NOT NULL AND a.model NOT LIKE 'gemini%'
      AND a.created_at >= (span.starts - interval '5 months') AT TIME ZONE 'Asia/Kolkata'
      AND a.created_at < (span.starts + interval '1 month') AT TIME ZONE 'Asia/Kolkata'
  ), work AS (
    SELECT task, model, count(*) AS calls, count(*) FILTER (WHERE status<>'success') AS failed,
      sum(input) AS input, sum(output) AS output, round(sum(inr),4) AS inr, count(*) FILTER (WHERE NOT exact_usage) AS guessed
    FROM calls, span WHERE ours AND month=span.starts GROUP BY task, model
  ), tracked AS (
    -- Explain the PPT was not booked before this update. Calls after the first booked one are never counted twice.
    SELECT min(a.created_at) AS since FROM public.ai_gateway_attempts a WHERE a.task='explain-document'
  ), earlier AS (
    SELECT l.id, coalesce(l.metadata->>'model','gpt-6.1-terra') AS model, l.metadata->>'resourceId' AS resource
    FROM public.activity_log l CROSS JOIN span CROSS JOIN tracked
    WHERE l.action='guide:admin_generate_document' AND (tracked.since IS NULL OR l.created_at<tracked.since)
      AND l.created_at >= span.starts AT TIME ZONE 'Asia/Kolkata' AND l.created_at < (span.starts+interval '1 month') AT TIME ZONE 'Asia/Kolkata'
  ), guessed AS (
    -- Four letters are about one token. Hidden thinking is not in the saved text, so this is a lower bound.
    SELECT count(*) AS calls, sum((least(coalesce(d.letters,20000),64000)/4.0*coalesce(p.input_rate,1)
      + coalesce(x.letters,24000)/4.0*coalesce(p.output_rate,5))/1000000) AS usd
    FROM earlier e
    LEFT JOIN LATERAL (SELECT length(g.overview)+length(g.sections_json::text) AS letters, g.resource_version_id
      FROM public.guide_document_explanations g WHERE g.resource_id=e.resource AND g.is_shared ORDER BY g.updated_at DESC LIMIT 1) x ON true
    LEFT JOIN LATERAL (SELECT sum(length(c.content)) AS letters FROM public.document_chunks c WHERE c.version_id=x.resource_version_id) d ON true
    LEFT JOIN LATERAL (SELECT r.input_rate, r.output_rate FROM public.ai_gateway_pricing r WHERE r.model=e.model AND r.effective_at<=now() ORDER BY r.effective_at DESC LIMIT 1) p ON true
  )
  SELECT jsonb_build_object(
    'month',to_char(span.starts,'YYYY-MM'),
    'work',coalesce((SELECT jsonb_agg(to_jsonb(work) ORDER BY work.inr DESC, work.calls DESC) FROM work),'[]'::jsonb),
    'students',(SELECT jsonb_build_object('calls',count(*),'inr',round(coalesce(sum(inr),0),2)) FROM calls WHERE NOT ours AND month=span.starts),
    'months',(SELECT jsonb_agg(jsonb_build_object('month',to_char(m,'YYYY-MM'),
        -- A search happens inside a call that is already counted.
        'calls',(SELECT count(*) FROM calls WHERE ours AND month=m AND model<>'gpt-web-search'),
        'inr',(SELECT round(coalesce(sum(inr),0),2) FROM calls WHERE ours AND month=m)) ORDER BY m DESC)
      FROM generate_series(span.starts-interval '5 months',span.starts,interval '1 month') m),
    'google',(SELECT coalesce(sum(chapter_chars+doubt_chars),0) FROM public.tutor_google_voice WHERE month=span.starts::date),
    'earlier',(SELECT jsonb_build_object('calls',calls,'inr',round(coalesce(usd,0)*coalesce((SELECT (settings->>'fx')::numeric FROM public.ai_gateway_config WHERE singleton),90),2)) FROM guessed))
  FROM span
$$;
REVOKE ALL ON FUNCTION public.admin_ai_usage(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_ai_usage(date) TO service_role;
