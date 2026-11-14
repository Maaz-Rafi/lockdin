-- Archive channels while retaining their message history and reports.
UPDATE public.hub_spaces
SET archived_at = now(), topic = gen_random_uuid()
WHERE kind = 'channel' AND archived_at IS NULL
  AND (subject_id IS NOT NULL OR slug IN ('accounting','business-mathematics','anthropology','study-lounge'));
