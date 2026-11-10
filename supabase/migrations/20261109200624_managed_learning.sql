-- Additive content foundation. The applied profiles/auth migration is left intact.
CREATE TABLE public.subjects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 200),
 code text NOT NULL UNIQUE, slug text NOT NULL UNIQUE CHECK(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 semester int NOT NULL CHECK(semester BETWEEN 1 AND 12), description text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 sort_order int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.units (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject_id uuid NOT NULL REFERENCES public.subjects ON DELETE RESTRICT,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 200), unit_number int NOT NULL CHECK(unit_number > 0),
 description text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 sort_order int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(subject_id,id)
);
CREATE TABLE public.topics (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), unit_id uuid NOT NULL REFERENCES public.units ON DELETE RESTRICT,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 200), description text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')), sort_order int NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.resources (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, subject_id uuid NOT NULL REFERENCES public.subjects ON DELETE RESTRICT,
 unit_id uuid, title text NOT NULL CHECK(length(title) BETWEEN 1 AND 240), description text NOT NULL DEFAULT '',
 category text NOT NULL DEFAULT 'premium' CHECK(category IN ('teacher','student','premium')),
 file_kind text NOT NULL DEFAULT 'pdf' CHECK(file_kind IN ('pdf','pptx','link')), reference_url text,
 source_attribution text NOT NULL DEFAULT '', distribution_permission text NOT NULL DEFAULT '', distribution_approved boolean NOT NULL DEFAULT false,
 preview_enabled boolean NOT NULL DEFAULT true, requires_subscription boolean NOT NULL DEFAULT true, is_ai_enabled boolean NOT NULL DEFAULT true,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 active_version_id uuid, pending_version_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(subject_id,unit_id) REFERENCES public.units(subject_id,id) ON DELETE RESTRICT,
 CHECK(requires_subscription OR (category='teacher' AND file_kind='pptx')),
 CHECK(file_kind <> 'link' OR (category <> 'premium' AND reference_url ~ '^https?://')),
 CHECK(status <> 'published' OR (distribution_approved AND length(distribution_permission)>0 AND
   (category='premium' OR length(source_attribution)>0) AND (file_kind='link' OR (unit_id IS NOT NULL AND active_version_id IS NOT NULL))))
);
CREATE TABLE public.resource_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), resource_id text NOT NULL REFERENCES public.resources ON DELETE RESTRICT,
 original_path text NOT NULL UNIQUE, file_name text NOT NULL, mime_type text NOT NULL,
 file_size bigint NOT NULL CHECK(file_size BETWEEN 1 AND 52428800),
 status text NOT NULL DEFAULT 'uploading' CHECK(status IN ('uploading','queued','processing','ready','failed')),
 page_count int NOT NULL DEFAULT 0 CHECK(page_count BETWEEN 0 AND 300), warnings text NOT NULL DEFAULT '',
 checksum text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(resource_id,id)
);
ALTER TABLE public.resources ADD CONSTRAINT resource_active_version FOREIGN KEY(id,active_version_id) REFERENCES public.resource_versions(resource_id,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE public.resources ADD CONSTRAINT resource_pending_version FOREIGN KEY(id,pending_version_id) REFERENCES public.resource_versions(resource_id,id) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE public.resource_pages (
 version_id uuid NOT NULL REFERENCES public.resource_versions ON DELETE CASCADE, page_number int NOT NULL CHECK(page_number BETWEEN 1 AND 300),
 object_path text NOT NULL UNIQUE, width int NOT NULL CHECK(width BETWEEN 1 AND 2400), height int NOT NULL CHECK(height BETWEEN 1 AND 2400),
 PRIMARY KEY(version_id,page_number)
);
CREATE TABLE public.document_chunks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), resource_id text NOT NULL REFERENCES public.resources ON DELETE RESTRICT,
 version_id uuid NOT NULL REFERENCES public.resource_versions ON DELETE CASCADE, page_number int NOT NULL CHECK(page_number BETWEEN 1 AND 300),
 chunk_index int NOT NULL, content text NOT NULL CHECK(length(content) BETWEEN 1 AND 10000),
 search_vector tsvector GENERATED ALWAYS AS (to_tsvector('english',content)) STORED,
 UNIQUE(version_id,chunk_index)
);
CREATE TABLE public.subscription_entitlements (
 student_id uuid PRIMARY KEY REFERENCES public.profiles ON DELETE CASCADE,
 starts_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz,
 note text NOT NULL DEFAULT '', granted_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), CHECK(expires_at > starts_at)
);
CREATE TABLE public.syllabus_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject_id uuid NOT NULL REFERENCES public.subjects ON DELETE RESTRICT,
 exam_type text NOT NULL CHECK(exam_type IN ('mid_sem','end_sem')), title text NOT NULL, instructions text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')), sort_order int NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX syllabus_one_published ON public.syllabus_revisions(subject_id,exam_type) WHERE status='published';
CREATE TABLE public.syllabus_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), syllabus_id uuid NOT NULL REFERENCES public.syllabus_revisions ON DELETE CASCADE,
 topic_id uuid NOT NULL REFERENCES public.topics ON DELETE RESTRICT, included boolean NOT NULL DEFAULT true,
 note text NOT NULL DEFAULT '', sort_order int NOT NULL DEFAULT 0, UNIQUE(syllabus_id,topic_id)
);
CREATE TABLE public.student_topic_progress (
 student_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE, topic_id uuid NOT NULL REFERENCES public.topics ON DELETE RESTRICT,
 completed boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(student_id,topic_id)
);
CREATE TABLE public.exam_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, semester int NOT NULL CHECK(semester BETWEEN 1 AND 12),
 exam_type text NOT NULL CHECK(exam_type IN ('mid_sem','end_sem')), start_date date NOT NULL, start_time time,
 end_date date, timezone text NOT NULL DEFAULT 'Asia/Kolkata' CHECK(timezone='Asia/Kolkata'),
 active boolean NOT NULL DEFAULT true, featured boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','archived')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(end_date IS NULL OR end_date >= start_date)
);
CREATE UNIQUE INDEX exam_one_featured ON public.exam_events(featured) WHERE featured AND active AND status='published';
CREATE TABLE public.resource_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version_id uuid NOT NULL UNIQUE REFERENCES public.resource_versions ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','ready','failed')),
 attempts int NOT NULL DEFAULT 0, lease_token uuid, lease_expires_at timestamptz, worker_id text,
 error text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.worker_heartbeats (id text PRIMARY KEY, last_seen_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor text NOT NULL, action text NOT NULL, entity_type text NOT NULL, entity_id text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.study_chat_sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.study_chat_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.study_chat_sessions ON DELETE CASCADE, role text NOT NULL CHECK(role IN ('user','assistant')), content text NOT NULL CHECK(length(content)<=30000), resource_versions uuid[] NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_rate_limits (key text PRIMARY KEY, window_start timestamptz NOT NULL, attempts int NOT NULL);

CREATE INDEX units_subject_idx ON public.units(subject_id,sort_order);
CREATE INDEX topics_unit_idx ON public.topics(unit_id,sort_order);
CREATE INDEX resources_subject_idx ON public.resources(subject_id,status);
CREATE INDEX resources_unit_idx ON public.resources(unit_id);
CREATE INDEX versions_resource_idx ON public.resource_versions(resource_id);
CREATE INDEX chunks_resource_idx ON public.document_chunks(resource_id,version_id);
CREATE INDEX chunks_fts_idx ON public.document_chunks USING gin(search_vector);
CREATE INDEX syllabus_subject_idx ON public.syllabus_revisions(subject_id);
CREATE INDEX syllabus_topics_idx ON public.syllabus_items(topic_id);
CREATE INDEX progress_topic_idx ON public.student_topic_progress(topic_id);
CREATE INDEX jobs_queue_idx ON public.resource_jobs(status,created_at);
CREATE INDEX chat_user_idx ON public.study_chat_sessions(user_id);
CREATE INDEX chat_messages_idx ON public.study_chat_messages(session_id,created_at);

-- Service-only by default. Never expose storage keys, originals, chunks, or job credentials to students.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['subjects','units','topics','resources','resource_versions','resource_pages','document_chunks','subscription_entitlements','syllabus_revisions','syllabus_items','student_topic_progress','exam_events','resource_jobs','worker_heartbeats','learning_audit_logs','study_chat_sessions','study_chat_messages','learning_rate_limits'] LOOP
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
   EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['subjects','units','topics','resources','subscription_entitlements','syllabus_revisions','syllabus_items','student_topic_progress','exam_events'] LOOP
   EXECUTE format('CREATE TRIGGER touch_%I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION lockdin_private.touch_profile()',t,t);
 END LOOP;
END $$;
GRANT SELECT ON public.subjects,public.units,public.topics,public.resources,public.syllabus_revisions,public.syllabus_items,public.subscription_entitlements,public.student_topic_progress TO authenticated;
GRANT INSERT,UPDATE,DELETE ON public.student_topic_progress TO authenticated;
GRANT SELECT ON public.exam_events TO anon,authenticated;
CREATE POLICY subjects_read ON public.subjects FOR SELECT TO authenticated USING(status='published' AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.status='approved'));
CREATE POLICY units_read ON public.units FOR SELECT TO authenticated USING(status='published' AND EXISTS(SELECT 1 FROM public.subjects s WHERE s.id=subject_id));
CREATE POLICY topics_read ON public.topics FOR SELECT TO authenticated USING(status='published' AND EXISTS(SELECT 1 FROM public.units u WHERE u.id=unit_id));
CREATE POLICY resources_read ON public.resources FOR SELECT TO authenticated USING(status='published' AND EXISTS(SELECT 1 FROM public.subjects s WHERE s.id=subject_id) AND (unit_id IS NULL OR EXISTS(SELECT 1 FROM public.units u WHERE u.id=unit_id)));
CREATE POLICY syllabus_read ON public.syllabus_revisions FOR SELECT TO authenticated USING(status='published' AND EXISTS(SELECT 1 FROM public.subjects s WHERE s.id=subject_id));
CREATE POLICY syllabus_items_read ON public.syllabus_items FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.syllabus_revisions s WHERE s.id=syllabus_id));
CREATE POLICY own_entitlement ON public.subscription_entitlements FOR SELECT TO authenticated USING(student_id=(SELECT auth.uid()));
CREATE POLICY own_progress ON public.student_topic_progress FOR ALL TO authenticated USING(student_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid()) AND p.status='approved')) WITH CHECK(student_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.topics t WHERE t.id=topic_id));
CREATE POLICY exam_public ON public.exam_events FOR SELECT TO anon,authenticated USING(status='published' AND active);

-- Atomic, service-only RPCs. No definer rights or browser-supplied authorization claims.
CREATE FUNCTION public.claim_resource_job(p_worker text) RETURNS SETOF public.resource_jobs LANGUAGE plpgsql SET search_path='' AS $$
DECLARE picked uuid; BEGIN
 INSERT INTO public.worker_heartbeats(id) VALUES(p_worker) ON CONFLICT(id) DO UPDATE SET last_seen_at=now();
 UPDATE public.resource_jobs SET status='failed',error='Worker lease expired. Retry from the admin panel.',lease_token=NULL WHERE status='processing' AND lease_expires_at<now() AND attempts>=3;
 SELECT j.id INTO picked FROM public.resource_jobs j JOIN public.resource_versions v ON v.id=j.version_id JOIN public.resources r ON r.id=v.resource_id
 WHERE (j.status='queued' OR (j.status='processing' AND j.lease_expires_at<now())) AND j.attempts<3 AND r.pending_version_id=v.id AND r.status<>'archived'
 ORDER BY j.created_at FOR UPDATE OF j SKIP LOCKED LIMIT 1;
 IF picked IS NULL THEN RETURN; END IF;
 RETURN QUERY UPDATE public.resource_jobs SET status='processing',attempts=attempts+1,lease_token=gen_random_uuid(),lease_expires_at=now()+interval '15 minutes',worker_id=p_worker,updated_at=now() WHERE id=picked RETURNING *;
 UPDATE public.resource_versions SET status='processing' WHERE id=(SELECT version_id FROM public.resource_jobs WHERE id=picked);
END $$;

CREATE FUNCTION public.complete_resource_job(p_job uuid,p_lease uuid,p_pages jsonb,p_chunks jsonb,p_warnings text,p_checksum text) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE j public.resource_jobs; v public.resource_versions; r public.resources; BEGIN
 SELECT * INTO j FROM public.resource_jobs WHERE id=p_job FOR UPDATE;
 IF j.status<>'processing' OR j.lease_token IS DISTINCT FROM p_lease OR j.lease_expires_at<now() THEN RAISE EXCEPTION 'Invalid worker lease'; END IF;
 SELECT * INTO v FROM public.resource_versions WHERE id=j.version_id;
 SELECT * INTO r FROM public.resources WHERE id=v.resource_id FOR UPDATE;
 IF r.pending_version_id IS DISTINCT FROM v.id OR r.status='archived' THEN RAISE EXCEPTION 'Superseded resource version'; END IF;
 IF jsonb_array_length(p_pages) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'Invalid page count'; END IF;
 DELETE FROM public.document_chunks WHERE version_id=v.id;
 DELETE FROM public.resource_pages WHERE version_id=v.id;
 INSERT INTO public.resource_pages(version_id,page_number,object_path,width,height)
 SELECT v.id,x.page_number,x.object_path,x.width,x.height FROM jsonb_to_recordset(p_pages) AS x(page_number int,object_path text,width int,height int);
 INSERT INTO public.document_chunks(resource_id,version_id,page_number,chunk_index,content)
 SELECT v.resource_id,v.id,x.page_number,x.chunk_index,x.content FROM jsonb_to_recordset(p_chunks) AS x(page_number int,chunk_index int,content text);
 UPDATE public.resource_versions SET status='ready',page_count=jsonb_array_length(p_pages),warnings=left(p_warnings,4000),checksum=p_checksum WHERE id=v.id;
 UPDATE public.resources SET active_version_id=v.id,pending_version_id=NULL WHERE id=r.id;
 UPDATE public.resource_jobs SET status='ready',lease_token=NULL,lease_expires_at=NULL,error='' WHERE id=j.id;
END $$;
CREATE FUNCTION public.learning_rate_limit(p_key text,p_limit int,p_seconds int) RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE n int; BEGIN
 INSERT INTO public.learning_rate_limits(key,window_start,attempts) VALUES(p_key,now(),1)
 ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN public.learning_rate_limits.window_start<now()-make_interval(secs=>p_seconds) THEN 1 ELSE public.learning_rate_limits.attempts+1 END,
 window_start=CASE WHEN public.learning_rate_limits.window_start<now()-make_interval(secs=>p_seconds) THEN now() ELSE public.learning_rate_limits.window_start END RETURNING attempts INTO n;
 RETURN n<=p_limit;
END $$;
CREATE FUNCTION public.publish_syllabus(p_id uuid) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE s public.syllabus_revisions; BEGIN
 SELECT * INTO s FROM public.syllabus_revisions WHERE id=p_id FOR UPDATE;
 PERFORM 1 FROM public.subjects WHERE id=s.subject_id FOR UPDATE;
 IF s.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.syllabus_items WHERE syllabus_id=s.id AND included) THEN RAISE EXCEPTION 'Syllabus needs included topics'; END IF;
 IF EXISTS(SELECT 1 FROM public.syllabus_items i JOIN public.topics t ON t.id=i.topic_id JOIN public.units u ON u.id=t.unit_id WHERE i.syllabus_id=s.id AND (u.subject_id<>s.subject_id OR t.status<>'published' OR u.status<>'published')) THEN RAISE EXCEPTION 'Topics must belong to this subject and be published'; END IF;
 UPDATE public.syllabus_revisions SET status='archived' WHERE subject_id=s.subject_id AND exam_type=s.exam_type AND status='published' AND id<>s.id;
 UPDATE public.syllabus_revisions SET status='published' WHERE id=s.id;
END $$;
CREATE FUNCTION public.feature_exam(p_id uuid) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(731940);
 UPDATE public.exam_events SET featured=false WHERE featured;
 UPDATE public.exam_events SET featured=true WHERE id=p_id AND active AND status='published';
 IF NOT FOUND THEN RAISE EXCEPTION 'Publish and activate this event first'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.claim_resource_job(text),public.complete_resource_job(uuid,uuid,jsonb,jsonb,text,text),public.learning_rate_limit(text,int,int),public.publish_syllabus(uuid),public.feature_exam(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_resource_job(text),public.complete_resource_job(uuid,uuid,jsonb,jsonb,text,text),public.learning_rate_limit(text,int,int),public.publish_syllabus(uuid),public.feature_exam(uuid) TO service_role;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES
 ('learning-originals','learning-originals',false,52428800,ARRAY['application/pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation']),
 ('learning-previews','learning-previews',false,2097152,ARRAY['image/jpeg']) ON CONFLICT(id) DO NOTHING;
-- No anon/authenticated storage policies: previews are delivered through checked server routes.
