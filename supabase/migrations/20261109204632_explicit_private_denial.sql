-- Explicit defense in depth. No client grants are added; service_role still bypasses RLS.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['document_chunks','learning_audit_logs','learning_rate_limits','resource_jobs','resource_pages','resource_versions','study_chat_messages','study_chat_sessions','study_personal_sources','worker_heartbeats'] LOOP
  EXECUTE format('CREATE POLICY no_client_access ON public.%I AS RESTRICTIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false)',t);
 END LOOP;
END $$;
CREATE POLICY protect_learning_files ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
 USING (bucket_id NOT IN ('learning-originals','learning-previews'))
 WITH CHECK (bucket_id NOT IN ('learning-originals','learning-previews'));
