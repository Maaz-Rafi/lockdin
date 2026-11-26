-- Explicit defense-in-depth restrictive denial policies for service-role-only tables
-- that have RLS enabled without direct client policies. Idempotent across Staging/Production.
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      ('lockdin_private', 'membership_reconcile_tokens'),
      ('public', 'academic_semesters'),
      ('public', 'ai_openai_student_allowances'),
      ('public', 'battle_join_requests'),
      ('public', 'learning_catalog_revision'),
      ('public', 'membership_ai_budget'),
      ('public', 'semester_subjects'),
      ('public', 'student_chapter_progress'),
      ('public', 'student_xp_awards'),
      ('public', 'study_packs'),
      ('public', 'study_personal_document_chunks'),
      ('public', 'study_personal_documents'),
      ('public', 'syllabus_documents')
    ) AS v(schema_name, table_name)
  LOOP
    IF to_regclass(format('%I.%I', rec.schema_name, rec.table_name)) IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM pg_catalog.pg_policies
         WHERE schemaname = rec.schema_name
           AND tablename = rec.table_name
           AND policyname = 'no_client_access'
       ) THEN
      EXECUTE format(
        'CREATE POLICY no_client_access ON %I.%I AS RESTRICTIVE FOR ALL TO anon,authenticated USING (false) WITH CHECK (false)',
        rec.schema_name,
        rec.table_name
      );
    END IF;
  END LOOP;
END $$;
