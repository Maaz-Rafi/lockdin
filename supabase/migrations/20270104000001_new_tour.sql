-- LOCKD.IN: the new picture tour runs once for everybody, also for students who saw the old introduction.
-- Safe to run again. Old rows stay and count as tour 1.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='student_introduction' AND column_name='tour') THEN
    ALTER TABLE public.student_introduction ADD COLUMN tour smallint NOT NULL DEFAULT 1;
    UPDATE public.student_introduction_settings SET enabled=true WHERE singleton;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
