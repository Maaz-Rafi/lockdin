ALTER TABLE public.units ADD COLUMN display_label text CHECK (char_length(display_label) <= 60);

CREATE TABLE public.student_chapter_progress (
  student_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  chapter_id uuid NOT NULL REFERENCES public.units ON DELETE CASCADE,
  PRIMARY KEY (student_id, chapter_id)
);
CREATE INDEX student_chapter_progress_chapter_idx ON public.student_chapter_progress (chapter_id);
ALTER TABLE public.student_chapter_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_chapter_progress FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_chapter_progress TO service_role;

INSERT INTO public.student_chapter_progress (student_id, chapter_id)
SELECT progress.student_id, topic.unit_id
FROM public.student_topic_progress progress
JOIN public.topics topic ON topic.id = progress.topic_id AND topic.status = 'published'
JOIN public.units chapter ON chapter.id = topic.unit_id AND chapter.status = 'published'
JOIN public.subjects subject ON subject.id = chapter.subject_id AND subject.status = 'published'
WHERE progress.completed
GROUP BY progress.student_id, topic.unit_id
HAVING count(*) = (SELECT count(*) FROM public.topics t WHERE t.unit_id = topic.unit_id AND t.status = 'published');

CREATE SCHEMA IF NOT EXISTS lockdin_private;
REVOKE ALL ON SCHEMA lockdin_private FROM public, anon, authenticated;
GRANT USAGE ON SCHEMA lockdin_private TO authenticated;

CREATE FUNCTION lockdin_private.activate_my_google_profile()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  UPDATE public.profiles AS p SET status = 'approved'
  WHERE p.id = (SELECT auth.uid()) AND p.status = 'pending' AND p.role = 'student'
    AND EXISTS (
      SELECT 1 FROM auth.users u JOIN auth.identities i ON i.user_id = u.id
      WHERE u.id = p.id AND u.email <> '' AND u.email_confirmed_at IS NOT NULL
        AND i.provider = 'google' AND i.identity_data->'email_verified' = 'true'::jsonb
        AND lower(i.identity_data->>'email') = lower(u.email)
    );
$$;
REVOKE ALL ON FUNCTION lockdin_private.activate_my_google_profile() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.activate_my_google_profile() TO authenticated;

CREATE FUNCTION public.activate_my_google_profile()
RETURNS void LANGUAGE sql SET search_path = '' AS $$
  SELECT lockdin_private.activate_my_google_profile();
$$;
REVOKE ALL ON FUNCTION public.activate_my_google_profile() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_my_google_profile() TO authenticated;

UPDATE public.profiles AS p SET status = 'approved'
WHERE p.status = 'pending' AND p.role = 'student'
  AND EXISTS (
    SELECT 1 FROM auth.users u JOIN auth.identities i ON i.user_id = u.id
    WHERE u.id = p.id AND u.email <> '' AND u.email_confirmed_at IS NOT NULL
      AND i.provider = 'google' AND i.identity_data->'email_verified' = 'true'::jsonb
      AND lower(i.identity_data->>'email') = lower(u.email)
  );

CREATE INDEX study_chat_owner_idx ON public.study_chat_sessions (user_id);
CREATE INDEX study_chat_session_activity_idx ON public.study_chat_messages (session_id, created_at, id);

CREATE FUNCTION public.study_recent_conversations(p_owner uuid)
RETURNS TABLE(id uuid, title text, last_activity timestamptz)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT s.id, left(first_prompt.content, 120), activity.created_at
  FROM public.study_chat_sessions s
  CROSS JOIN LATERAL (
    SELECT m.content FROM public.study_chat_messages m
    WHERE m.session_id = s.id AND m.role = 'user'
    ORDER BY m.created_at, m.id LIMIT 1
  ) first_prompt
  CROSS JOIN LATERAL (
    SELECT m.created_at FROM public.study_chat_messages m
    WHERE m.session_id = s.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1
  ) activity
  WHERE s.user_id = p_owner
  ORDER BY activity.created_at DESC, s.id LIMIT 30;
$$;

INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types) VALUES
  ('study-private-originals', 'study-private-originals', false, 20971520, ARRAY[
    'application/pdf','application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain','image/jpeg','image/png'
  ]),
  ('study-private-previews', 'study-private-previews', false, 2097152, ARRAY['image/jpeg']);

CREATE POLICY protect_private_study_files ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (bucket_id NOT IN ('study-private-originals','study-private-previews'))
  WITH CHECK (bucket_id NOT IN ('study-private-originals','study-private-previews'));

CREATE TABLE public.study_personal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 240),
  mime_type text NOT NULL,
  file_size integer NOT NULL CHECK (file_size BETWEEN 1 AND 20971520),
  status text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading','queued','processing','ready','failed','deleted')),
  page_count integer NOT NULL DEFAULT 0 CHECK (page_count BETWEEN 0 AND 300),
  indexed boolean NOT NULL DEFAULT false,
  error text,
  lease_token uuid,
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  purge_after timestamptz
);
CREATE INDEX study_private_document_owner_idx ON public.study_personal_documents (user_id, created_at DESC);
CREATE INDEX study_private_document_queue_idx ON public.study_personal_documents (created_at)
  WHERE status IN ('queued','processing');
CREATE INDEX study_private_document_cleanup_idx ON public.study_personal_documents (purge_after)
  WHERE status IN ('uploading','deleted');

CREATE TABLE public.study_personal_document_chunks (
  document_id uuid NOT NULL REFERENCES public.study_personal_documents ON DELETE CASCADE,
  chunk_index integer NOT NULL,
  page_number integer NOT NULL CHECK (page_number BETWEEN 1 AND 300),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 10000),
  search_vector tsvector GENERATED ALWAYS AS (to_tsvector('english',content)) STORED,
  PRIMARY KEY (document_id, chunk_index)
);
ALTER TABLE public.study_personal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_personal_document_chunks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.study_personal_documents, public.study_personal_document_chunks FROM public, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.study_personal_documents, public.study_personal_document_chunks TO service_role;

CREATE FUNCTION public.reserve_study_document(p_owner uuid, p_title text, p_mime text, p_size integer)
RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE document_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text, 924611));
  IF (SELECT coalesce(sum(file_size), 0) + p_size > 104857600 OR count(*) >= 250
      FROM public.study_personal_documents WHERE user_id = p_owner) THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.study_personal_documents(user_id,title,mime_type,file_size,purge_after)
  VALUES (p_owner,p_title,p_mime,p_size,now() + interval '2 hours 10 minutes')
  RETURNING id INTO document_id;
  RETURN document_id;
END;
$$;

CREATE FUNCTION public.claim_study_document(p_mimes text[])
RETURNS SETOF public.study_personal_documents LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.study_personal_documents SET status='failed', error='worker_timeout'
    WHERE status='processing' AND lease_until < now() AND attempts >= 3;
  RETURN QUERY
    WITH candidate AS (
      SELECT d.id FROM public.study_personal_documents d
      WHERE d.mime_type=ANY(p_mimes)
        AND (d.status='queued' OR (d.status='processing' AND d.lease_until < now()))
      ORDER BY d.created_at FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE public.study_personal_documents d SET status='processing', lease_token=gen_random_uuid(),
      lease_until=now() + interval '25 minutes', attempts=d.attempts+1, error=NULL
    FROM candidate WHERE d.id=candidate.id RETURNING d.*;
END;
$$;

CREATE FUNCTION public.complete_study_document(p_id uuid, p_lease uuid, p_pages int, p_chunks jsonb)
RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.study_personal_documents SET status='ready', page_count=p_pages,
    indexed=jsonb_array_length(p_chunks)>0, lease_until=NULL, error=NULL
  WHERE id=p_id AND lease_token=p_lease AND lease_until > now() AND status='processing';
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.study_personal_document_chunks(document_id,chunk_index,page_number,content)
    SELECT p_id, c.chunk_index, c.page_number, c.content
    FROM jsonb_to_recordset(p_chunks) AS c(chunk_index int,page_number int,content text);
  RETURN true;
END;
$$;

CREATE FUNCTION public.delete_study_document(p_id uuid, p_owner uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.study_personal_documents SET status='deleted', indexed=false, error=NULL,
    purge_after=greatest(now(), coalesce(purge_after, now()), coalesce(lease_until + interval '2 hours', now()))
  WHERE id=p_id AND user_id=p_owner AND status <> 'deleted';
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM public.study_personal_document_chunks WHERE document_id=p_id;
  RETURN true;
END;
$$;

CREATE FUNCTION public.study_private_passages(p_owner uuid, p_ids uuid[], p_question text, p_overview boolean)
RETURNS TABLE(resource_id text, version_id uuid, page_number int, content text, score real)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH terms AS (
    SELECT to_tsquery('english',coalesce(string_agg(quote_literal(term),' | '),'')) AS query
    FROM (SELECT unnest(tsvector_to_array(to_tsvector('english',left(p_question,1200)))) AS term LIMIT 24) lexemes
  ), scored AS (
    SELECT c.document_id, c.page_number, c.chunk_index,
      CASE WHEN p_overview THEN 0::real ELSE ts_rank_cd(c.search_vector,t.query) END AS score,
      ntile(4) OVER (PARTITION BY c.document_id ORDER BY c.page_number,c.chunk_index) AS band
    FROM public.study_personal_document_chunks c
    JOIN public.study_personal_documents d ON d.id=c.document_id
    CROSS JOIN terms t
    WHERE d.id=ANY(p_ids) AND d.user_id=p_owner AND d.status='ready'
  ), ranked AS (
    SELECT s.*, row_number() OVER (PARTITION BY s.document_id,s.band ORDER BY
      CASE WHEN s.band=4 THEN -s.chunk_index ELSE s.chunk_index END) AS sample,
      row_number() OVER (PARTITION BY s.document_id ORDER BY s.score DESC,s.chunk_index) AS rank
    FROM scored s
  )
  SELECT 'document-' || r.document_id::text, r.document_id, r.page_number, left(c.content,1800), r.score
  FROM ranked r JOIN public.study_personal_document_chunks c USING (document_id,chunk_index)
  WHERE r.sample=1 OR (r.rank<=4 AND r.score>0)
  ORDER BY r.document_id,r.score DESC,r.chunk_index;
$$;

REVOKE ALL ON FUNCTION public.study_recent_conversations(uuid), public.reserve_study_document(uuid,text,text,integer),
  public.claim_study_document(text[]), public.complete_study_document(uuid,uuid,int,jsonb),
  public.delete_study_document(uuid,uuid), public.study_private_passages(uuid,uuid[],text,boolean)
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.study_recent_conversations(uuid), public.reserve_study_document(uuid,text,text,integer),
  public.claim_study_document(text[]), public.complete_study_document(uuid,uuid,int,jsonb),
  public.delete_study_document(uuid,uuid), public.study_private_passages(uuid,uuid[],text,boolean) TO service_role;
