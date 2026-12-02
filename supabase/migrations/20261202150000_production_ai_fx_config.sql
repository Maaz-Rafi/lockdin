-- Configure OpenAI USD/INR exchange rate and free-tier baseline where uninitialized (Production parity with Staging).
UPDATE public.ai_gateway_config
SET settings = jsonb_set(
  jsonb_set(
    CASE
      WHEN settings->>'tier' = 'unverified'
        THEN jsonb_set(settings, '{tier}', '"free"'::jsonb)
      ELSE settings
    END,
    '{fx}',
    COALESCE(NULLIF(settings->'fx', 'null'::jsonb), '94.1997'::jsonb)
  ),
  '{fxAt}',
  COALESCE(NULLIF(settings->'fxAt', 'null'::jsonb), '"2026-11-13"'::jsonb)
)
WHERE singleton
  AND (
    settings->'fx' IS NULL
    OR settings->'fx' = 'null'::jsonb
    OR settings->>'tier' = 'unverified'
  );
