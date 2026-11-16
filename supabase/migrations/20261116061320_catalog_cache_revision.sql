CREATE TABLE public.learning_catalog_revision (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO public.learning_catalog_revision DEFAULT VALUES;

ALTER TABLE public.learning_catalog_revision ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_catalog_revision FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, UPDATE (revision) ON public.learning_catalog_revision TO service_role;

CREATE FUNCTION lockdin_private.bump_learning_catalog_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.learning_catalog_revision SET revision = pg_catalog.gen_random_uuid() WHERE singleton;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION lockdin_private.bump_learning_catalog_revision() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  catalog_table text;
BEGIN
  FOREACH catalog_table IN ARRAY ARRAY['subjects', 'units', 'topics', 'syllabus_revisions', 'syllabus_items', 'syllabus_documents'] LOOP
    EXECUTE format(
      'CREATE TRIGGER bump_learning_catalog_revision
       AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I
       FOR EACH STATEMENT EXECUTE FUNCTION lockdin_private.bump_learning_catalog_revision()',
      catalog_table
    );
  END LOOP;
END;
$$;
