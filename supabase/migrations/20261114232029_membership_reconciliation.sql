ALTER TABLE public.membership_purchases
  ADD COLUMN reconcile_after timestamptz,
  ADD COLUMN reconcile_lease uuid;
CREATE INDEX membership_reconcile_due ON public.membership_purchases
  ((coalesce(reconcile_after,reserved_until)),id)
  WHERE state IN ('creating','pending','expired');

CREATE TABLE lockdin_private.membership_reconcile_tokens (
  digest bytea PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
ALTER TABLE lockdin_private.membership_reconcile_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lockdin_private.membership_reconcile_tokens FROM PUBLIC,anon,authenticated;
GRANT DELETE ON lockdin_private.membership_reconcile_tokens TO service_role;
GRANT SELECT (digest, expires_at) ON lockdin_private.membership_reconcile_tokens TO service_role;

CREATE FUNCTION public.membership_claim_reconciliation(p_token text)
RETURNS TABLE (id uuid, amount integer, provider_order text, lease uuid)
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN; END IF;
  DELETE FROM lockdin_private.membership_reconcile_tokens t
  WHERE t.digest=sha256(convert_to(p_token,'UTF8')) AND t.expires_at>now();
  IF NOT FOUND THEN RETURN; END IF;

  RETURN QUERY
  WITH due AS (
    SELECT p.id FROM public.membership_purchases p
    WHERE p.state IN ('creating','pending','expired') AND p.reserved_until<=now()
      AND (p.state<>'expired' OR p.reserved_until>now()-interval '7 days')
      AND coalesce(p.reconcile_after,p.reserved_until)<=now()
    ORDER BY coalesce(p.reconcile_after,p.reserved_until),p.id
    LIMIT 8 FOR UPDATE SKIP LOCKED
  )
  UPDATE public.membership_purchases p
  SET reconcile_after=now()+interval '5 minutes',reconcile_lease=gen_random_uuid()
  FROM due WHERE p.id=due.id
  RETURNING p.id,p.amount,p.provider_order,p.reconcile_lease;
END
$$;

CREATE FUNCTION public.membership_finish_reconciliation(p_purchase uuid,p_lease uuid,p_result text)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  UPDATE public.membership_purchases SET reconcile_lease=NULL,
    reconcile_after=now()+CASE p_result
      WHEN 'unpaid' THEN interval '6 hours'
      WHEN 'awaiting_capture' THEN interval '20 minutes'
      ELSE interval '5 minutes'
    END
  WHERE id=p_purchase AND reconcile_lease=p_lease;
END
$$;
REVOKE ALL ON FUNCTION public.membership_claim_reconciliation(text),
  public.membership_finish_reconciliation(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.membership_claim_reconciliation(text),
  public.membership_finish_reconciliation(uuid,uuid,text) TO service_role;
