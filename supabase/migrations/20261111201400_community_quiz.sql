CREATE TABLE public.community_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('topper','doubt')),
  subject_id uuid REFERENCES public.subjects ON DELETE RESTRICT,
  author_id uuid REFERENCES public.profiles ON DELETE SET NULL,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 100),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 6000),
  status text NOT NULL CHECK (status IN ('pending','published','rejected')),
  tags text[] NOT NULL DEFAULT '{}',
  search_vector tsvector GENERATED ALWAYS AS (to_tsvector('english',title || ' ' || content)) STORED,
  resolved boolean NOT NULL DEFAULT false,
  accepted_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind = 'doubt' OR (NOT resolved AND accepted_id IS NULL))
);
CREATE INDEX community_feed_idx ON public.community_posts(kind,status,created_at DESC,id);
CREATE INDEX community_search_idx ON public.community_posts USING gin(search_vector) WHERE status='published';
CREATE INDEX community_author_idx ON public.community_posts(author_id,created_at DESC);
CREATE TABLE public.community_likes (
  post_id uuid REFERENCES public.community_posts ON DELETE CASCADE,
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  PRIMARY KEY (post_id,student_id)
);
CREATE INDEX community_likes_student_idx ON public.community_likes(student_id);
CREATE TABLE public.community_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.community_posts ON DELETE CASCADE,
  parent_id uuid,
  author_id uuid REFERENCES public.profiles ON DELETE SET NULL,
  display_name text NOT NULL CHECK(length(display_name) BETWEEN 1 AND 100),
  content text CHECK(length(content) BETWEEN 1 AND 2500),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(post_id,id),
  FOREIGN KEY(post_id,parent_id) REFERENCES public.community_replies(post_id,id) ON DELETE CASCADE
);
ALTER TABLE public.community_posts ADD FOREIGN KEY(id,accepted_id)
  REFERENCES public.community_replies(post_id,id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE public.quiz_arena_requests (
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  request_id uuid NOT NULL,
  selection jsonb NOT NULL,
  free boolean NOT NULL,
  lease_until timestamptz NOT NULL,
  lease_token uuid NOT NULL DEFAULT gen_random_uuid(),
  result jsonb,
  PRIMARY KEY(student_id,request_id)
);
CREATE UNIQUE INDEX quiz_one_free ON public.quiz_arena_requests(student_id) WHERE free;

CREATE FUNCTION public.claim_quiz_arena(p_student uuid,p_request uuid,p_selection jsonb)
RETURNS TABLE(state text,result jsonb,lease_token uuid,free boolean) LANGUAGE plpgsql
SET search_path = '' AS $$
DECLARE saved public.quiz_arena_requests;
DECLARE paid boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_student::text, 112805));
  SELECT EXISTS(SELECT FROM public.subscription_entitlements e WHERE e.student_id=p_student
    AND e.revoked_at IS NULL AND e.starts_at<=now() AND e.expires_at>now()) INTO paid;
  SELECT * INTO saved FROM public.quiz_arena_requests r WHERE r.student_id=p_student AND r.request_id=p_request;
  IF FOUND THEN
    IF saved.selection IS DISTINCT FROM p_selection THEN RETURN QUERY SELECT 'conflict',NULL::jsonb,NULL::uuid,saved.free; RETURN; END IF;
    IF NOT saved.free AND NOT paid THEN RETURN QUERY SELECT 'subscription',NULL::jsonb,NULL::uuid,false; RETURN; END IF;
    IF saved.result IS NOT NULL THEN RETURN QUERY SELECT 'ready',saved.result,NULL::uuid,saved.free; RETURN; END IF;
    IF saved.lease_until>now() THEN RETURN QUERY SELECT 'busy',NULL::jsonb,NULL::uuid,saved.free; RETURN; END IF;
    DELETE FROM public.quiz_arena_requests r WHERE r.student_id=p_student AND r.request_id=p_request;
  END IF;
  DELETE FROM public.quiz_arena_requests r WHERE r.student_id=p_student AND r.result IS NULL AND r.lease_until<=now();
  IF NOT paid THEN
    SELECT * INTO saved FROM public.quiz_arena_requests r WHERE r.student_id=p_student AND r.free;
    IF FOUND THEN
      RETURN QUERY SELECT CASE WHEN saved.result IS NULL THEN 'busy' ELSE 'subscription' END,NULL::jsonb,NULL::uuid,true;
      RETURN;
    END IF;
  END IF;
  INSERT INTO public.quiz_arena_requests(student_id,request_id,selection,free,lease_until)
    VALUES(p_student,p_request,p_selection,NOT paid,now()+interval '3 minutes')
    RETURNING * INTO saved;
  RETURN QUERY SELECT 'claimed',NULL::jsonb,saved.lease_token,saved.free;
END $$;

DO $$ DECLARE tbl text; BEGIN
  FOREACH tbl IN ARRAY ARRAY['community_posts','community_likes','community_replies','quiz_arena_requests'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM public,anon,authenticated',tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role',tbl);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.claim_quiz_arena(uuid,uuid,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_quiz_arena(uuid,uuid,jsonb) TO service_role;

CREATE FUNCTION public.course_preview_lookup(p_id text,p_page integer)
RETURNS TABLE(resource jsonb,parents_published boolean,version_status text,page_count integer,object_path text)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT to_jsonb(r), s.status='published' AND (r.unit_id IS NULL OR c.status='published'),
    v.status,v.page_count,p.object_path
  FROM public.resources r JOIN public.subjects s ON s.id=r.subject_id
  LEFT JOIN public.units c ON c.id=r.unit_id AND c.subject_id=r.subject_id
  LEFT JOIN public.resource_versions v ON v.id=r.active_version_id AND v.resource_id=r.id
  LEFT JOIN public.resource_pages p ON p.version_id=v.id AND p.page_number=p_page
  WHERE r.id=p_id
$$;
REVOKE ALL ON FUNCTION public.course_preview_lookup(text,integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.course_preview_lookup(text,integer) TO service_role;

CREATE FUNCTION public.semester_focus(p_student uuid,p_semester integer)
RETURNS TABLE(completed bigint,total bigint) LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT count(progress.chapter_id),count(chapter.id)
  FROM public.units chapter JOIN public.subjects subject ON subject.id=chapter.subject_id
  LEFT JOIN public.student_chapter_progress progress ON progress.chapter_id=chapter.id AND progress.student_id=p_student
  WHERE subject.status='published' AND chapter.status='published' AND subject.semester=p_semester
$$;
REVOKE ALL ON FUNCTION public.semester_focus(uuid,integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.semester_focus(uuid,integer) TO service_role;

INSERT INTO public.community_posts (id,kind,subject_id,display_name,title,content,status) VALUES
('ca080000-0000-4000-8000-000000000001','topper',(SELECT id FROM public.subjects WHERE code='BBA101'),'The Journal Ace','How I scored 9.4 CGPA in BBA Sem 1 Accounting','The biggest mistake freshmen make is memorizing journal entries instead of visualizing cash inflows/outflows. Spend 20 minutes every evening doing 3 adjustments without looking at solutions. Keep your working notes neat — professors award 40% of marks for legible working steps!','published'),
('ca080000-0000-4000-8000-000000000002','topper',(SELECT id FROM public.subjects WHERE code='BBA103'),'EthnographyBuff','Navigating Cultural Anthropology Mid-Terms','Do not regurgitate textbook definitions. Professor loves when you cite contemporary consumer behavior in Bangalore cafes, tech parks, or retail delivery patterns. Tie every theoretical concept to a real local brand.','published');
