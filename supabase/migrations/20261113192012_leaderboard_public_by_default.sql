-- Apply to new profiles only. Keep each existing student's saved visibility.
ALTER TABLE public.profiles ALTER COLUMN is_public SET DEFAULT true;
