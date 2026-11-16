-- Run after the Student Experience migration in the isolated local database.
BEGIN;
INSERT INTO auth.users (id,email) VALUES
  ('fa800000-0000-0000-0000-000000000001','experience-one@example.invalid'),
  ('fa800000-0000-0000-0000-000000000002','experience-two@example.invalid');
UPDATE public.profiles SET status='approved' WHERE id::text LIKE 'fa800000%';

DO $$
DECLARE first_student uuid := 'fa800000-0000-0000-0000-000000000001';
        second_student uuid := 'fa800000-0000-0000-0000-000000000002';
        report uuid := gen_random_uuid();
        context jsonb := '{"feature":"vault","page":"/vault"}';
BEGIN
  IF has_table_privilege('authenticated','public.student_feedback','SELECT') OR
     has_table_privilege('anon','public.student_feedback_changes','SELECT') OR
     has_function_privilege('authenticated','public.update_student_feedback(uuid,integer,text,text,text,text,text)','EXECUTE') OR
     EXISTS(SELECT FROM storage.buckets WHERE id='student-feedback-images' AND public)
     THEN RAISE EXCEPTION 'Private workflow exposed'; END IF;

  INSERT INTO public.student_introduction(student_id,outcome) VALUES(first_student,'skipped');
  INSERT INTO public.student_introduction(student_id,outcome) VALUES(first_student,'completed') ON CONFLICT DO NOTHING;
  IF (SELECT outcome FROM public.student_introduction WHERE student_id=first_student)<>'skipped'
    THEN RAISE EXCEPTION 'First outcome was overwritten'; END IF;

  PERFORM public.submit_student_feedback(first_student,report,'material','Synthetic report','Synthetic details',NULL,context);
  PERFORM public.submit_student_feedback(first_student,report,'material','Synthetic report','Synthetic details',NULL,context);
  IF (SELECT attempts FROM public.learning_rate_limits WHERE key='student-feedback:'||first_student)<>1
    THEN RAISE EXCEPTION 'Retry consumed another submission'; END IF;
  BEGIN
    PERFORM public.submit_student_feedback(first_student,gen_random_uuid(),'material','Synthetic report','Synthetic details',NULL,context);
    RAISE EXCEPTION 'Duplicate was accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  IF NOT public.update_student_feedback(report,0,'fixture-admin','resolved','private note','internal summary','Visible response')
    OR public.update_student_feedback(report,0,'fixture-admin','resolved',NULL,NULL,'Duplicate notice')
    THEN RAISE EXCEPTION 'Revision control failed'; END IF;
  IF (SELECT count(*) FROM lockdin_private.inbox_items(first_student) WHERE href='/feedback?id='||report)<>1
    OR EXISTS (SELECT FROM lockdin_private.inbox_items(second_student) WHERE kind='feedback')
    THEN RAISE EXCEPTION 'Feedback inbox event was missing, duplicated, or exposed'; END IF;

  FOR n IN 1..4 LOOP
    PERFORM public.submit_student_feedback(first_student,gen_random_uuid(),'other','Fixture '||n,'Synthetic details',NULL,context);
  END LOOP;
  BEGIN
    PERFORM public.submit_student_feedback(first_student,gen_random_uuid(),'other','Rate cap','Synthetic details',NULL,context);
    RAISE EXCEPTION 'Rate cap was exceeded';
  EXCEPTION WHEN SQLSTATE 'P0429' THEN NULL;
  END;
END $$;

ROLLBACK;
