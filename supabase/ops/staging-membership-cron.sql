-- Apply only to lockdin-staging (hlhjukqalaprooxxqqje) after deploying the reconciliation-capable Edge function.
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

SELECT cron.schedule(
  'lockdin-membership-reconciliation',
  '*/5 * * * *',
  $job$
  DO $dispatch$
  DECLARE token text;
  BEGIN
    DELETE FROM lockdin_private.membership_reconcile_tokens WHERE expires_at<=now();
    IF EXISTS (
      SELECT FROM public.membership_purchases p
      WHERE p.state IN ('creating','pending','expired') AND p.reserved_until<=now()
        AND (p.state<>'expired' OR p.reserved_until>now()-interval '7 days')
        AND coalesce(p.reconcile_after,p.reserved_until)<=now()
    ) THEN
      token := replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','');
      INSERT INTO lockdin_private.membership_reconcile_tokens(digest,expires_at)
      VALUES (sha256(convert_to(token,'UTF8')),now()+interval '2 minutes');
      PERFORM net.http_post(
        url := 'https://hlhjukqalaprooxxqqje.supabase.co/functions/v1/membership-webhook/reconcile',
        headers := jsonb_build_object('Content-Type','application/json','x-lockdin-reconcile',token),
        timeout_milliseconds := 45000
      );
    END IF;
  END
  $dispatch$;
  $job$
);
