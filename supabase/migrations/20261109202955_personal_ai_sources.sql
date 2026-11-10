-- Preserve the existing personal-note feature without publishing private student text.
CREATE TABLE public.study_personal_sources (
 id text PRIMARY KEY DEFAULT ('note-'||gen_random_uuid()::text), user_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200), content text NOT NULL CHECK(length(content) BETWEEN 1 AND 20000), created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.study_personal_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.study_personal_sources FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.study_personal_sources TO service_role;
CREATE INDEX personal_source_user_idx ON public.study_personal_sources(user_id);
ALTER TABLE public.study_chat_messages ADD COLUMN source_ids text[] NOT NULL DEFAULT '{}';
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') AND NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='exam_events') THEN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_events;
 END IF;
END $$;
