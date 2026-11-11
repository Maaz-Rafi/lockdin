ALTER TABLE public.resources
  DROP CONSTRAINT resources_category_check,
  DROP CONSTRAINT resources_file_kind_check,
  DROP CONSTRAINT resources_check,
  DROP CONSTRAINT resources_check2,
  ADD CONSTRAINT resources_category_check CHECK (category IN ('teacher','student','premium','professor','brief_ai','handwritten','short_written')),
  ADD CONSTRAINT resources_file_kind_check CHECK (file_kind IN ('pdf','ppt','pptx','jpeg','png','link')),
  ADD CONSTRAINT resources_access_check CHECK (
    (category = 'professor' AND NOT requires_subscription AND file_kind IN ('pdf','ppt','pptx'))
    OR (category IN ('brief_ai','short_written') AND requires_subscription AND file_kind IN ('pdf','ppt','pptx'))
    OR (category = 'handwritten' AND requires_subscription AND file_kind IN ('pdf','jpeg','png'))
    OR (category IN ('teacher','student','premium') AND (requires_subscription OR (category='teacher' AND file_kind='pptx')))
  ),
  ADD CONSTRAINT resources_publication_check CHECK (status<>'published' OR (
    distribution_approved AND length(btrim(distribution_permission))>0
    AND (category NOT IN ('teacher','student','professor') OR length(btrim(source_attribution))>0)
    AND (file_kind='link' OR (unit_id IS NOT NULL AND active_version_id IS NOT NULL))
  )) NOT VALID;

-- The legacy check accepted whitespace. Existing rows keep their original state.
-- New or updated rows must satisfy the revised publication rule.

ALTER TABLE public.resource_versions
  ADD COLUMN permission jsonb,
  ADD COLUMN publish_requested boolean NOT NULL DEFAULT false;

ALTER TABLE public.worker_heartbeats ADD COLUMN supported_mimes text[] NOT NULL
  DEFAULT ARRAY['application/pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation'];

UPDATE storage.buckets SET allowed_mime_types = ARRAY[
  'application/pdf','application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg','image/png'
] WHERE id='learning-originals' AND NOT public;

ALTER TABLE public.topics ADD COLUMN chapter_coverage boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX topics_one_chapter_coverage ON public.topics(unit_id) WHERE chapter_coverage;

CREATE FUNCTION public.ensure_chapter_coverage() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  UPDATE public.topics SET name=NEW.name WHERE unit_id=NEW.id AND chapter_coverage AND name<>NEW.name;
  IF NEW.status='published' AND NOT EXISTS (
    SELECT 1 FROM public.topics WHERE unit_id=NEW.id AND status='published'
  ) THEN
    INSERT INTO public.topics(unit_id,name,status,chapter_coverage)
    VALUES(NEW.id,NEW.name,'published',true)
    ON CONFLICT(unit_id) WHERE chapter_coverage DO UPDATE SET name=EXCLUDED.name,status='published';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ensure_chapter_coverage AFTER INSERT OR UPDATE OF status,name ON public.units
FOR EACH ROW EXECUTE FUNCTION public.ensure_chapter_coverage();

INSERT INTO public.topics(unit_id,name,status,chapter_coverage)
SELECT u.id,u.name,'published',true FROM public.units u
WHERE u.status='published' AND NOT EXISTS (
  SELECT 1 FROM public.topics t WHERE t.unit_id=u.id AND t.status='published'
);

-- A client keeps this version UUID across retries. The resource and its version
-- are reserved together before issuing the external Storage upload ticket.
CREATE FUNCTION public.stage_chapter_material(
  p_id text, p_version uuid, p_item jsonb, p_permission jsonb, p_actor text
) RETURNS public.resource_versions LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item public.resources; version public.resource_versions;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id,0));
  SELECT * INTO item FROM public.resources WHERE id=p_id FOR UPDATE;
  SELECT * INTO version FROM public.resource_versions WHERE id=p_version;
  IF FOUND THEN
    IF version.resource_id<>p_id OR version.file_name<>p_item->>'file_name'
       OR version.file_size<>(p_item->>'file_size')::bigint OR version.mime_type<>p_item->>'mime_type'
       OR p_version IS DISTINCT FROM item.pending_version_id AND p_version IS DISTINCT FROM item.active_version_id
       OR item.status='archived'
    THEN RAISE EXCEPTION 'Material upload was superseded or changed' USING ERRCODE='P0001'; END IF;
    RETURN version;
  END IF;

  IF item.id IS NULL THEN
    IF p_id<>p_version::text THEN RAISE EXCEPTION 'Resource missing' USING ERRCODE='P0001'; END IF;
    INSERT INTO public.resources(id,subject_id,unit_id,title,category,file_kind,requires_subscription,is_ai_enabled)
    VALUES(p_id,(p_item->>'subject_id')::uuid,(p_item->>'unit_id')::uuid,p_item->>'title',
      p_item->>'category',p_item->>'file_kind',p_item->>'category'<>'professor',(p_item->>'is_ai_enabled')::boolean)
    RETURNING * INTO item;
  ELSE
    IF item.updated_at IS DISTINCT FROM (p_item->>'expected_update')::timestamptz OR item.status='archived'
       OR item.category<>p_item->>'category'
    THEN RAISE EXCEPTION 'Resource changed' USING ERRCODE='P0001'; END IF;
  END IF;

  IF (item.status='published' OR (p_item->>'publish_requested')::boolean)
    AND ((p_permission->>'approved')::boolean IS NOT TRUE OR coalesce(p_permission->>'statement','')=''
      OR (item.category='professor' AND coalesce(p_permission->>'attribution','')=''))
  THEN RAISE EXCEPTION 'Publication permission required' USING ERRCODE='P0001'; END IF;

  INSERT INTO public.resource_versions(id,resource_id,original_path,file_name,mime_type,file_size,permission,publish_requested)
  VALUES(p_version,p_id,p_id||'/'||p_version::text||'/original.'||(p_item->>'file_kind'),
    p_item->>'file_name',p_item->>'mime_type',(p_item->>'file_size')::bigint,
    p_permission || jsonb_build_object('actor',p_actor,'recorded_at',now()),(p_item->>'publish_requested')::boolean)
  RETURNING * INTO version;
  UPDATE public.resources SET pending_version_id=p_version,updated_at=now() WHERE id=p_id;
  INSERT INTO public.learning_audit_logs(actor,action,entity_type,entity_id)
  VALUES(p_actor,'stage-material','resources',p_id);
  RETURN version;
END $$;

CREATE FUNCTION public.queue_chapter_material(p_id text,p_version uuid,p_actor text) RETURNS text
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item public.resources; version public.resource_versions;
BEGIN
  SELECT * INTO item FROM public.resources WHERE id=p_id FOR UPDATE;
  SELECT * INTO version FROM public.resource_versions WHERE id=p_version AND resource_id=p_id FOR UPDATE;
  IF version.id IS NULL OR item.status='archived' OR
    (p_version IS DISTINCT FROM item.pending_version_id AND p_version IS DISTINCT FROM item.active_version_id)
  THEN RAISE EXCEPTION 'Upload changed' USING ERRCODE='P0001'; END IF;
  IF version.status NOT IN ('uploading','queued') THEN RETURN version.status; END IF;
  INSERT INTO public.resource_jobs(version_id) VALUES(p_version) ON CONFLICT(version_id) DO NOTHING;
  IF NOT FOUND AND version.status='queued' THEN RETURN 'queued'; END IF;
  UPDATE public.resource_versions SET status='queued' WHERE id=p_version;
  INSERT INTO public.learning_audit_logs(actor,action,entity_type,entity_id)
  VALUES(p_actor,'queue-conversion','resources',p_id);
  RETURN 'queued';
END $$;

CREATE FUNCTION public.edit_chapter_material(
  p_id text,p_item jsonb,p_permission jsonb,p_actor text
) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item public.resources; version public.resource_versions;
BEGIN
  SELECT * INTO item FROM public.resources WHERE id=p_id FOR UPDATE;
  IF item.id IS NULL OR item.updated_at IS DISTINCT FROM (p_item->>'expected_update')::timestamptz
  THEN RAISE EXCEPTION 'Material changed' USING ERRCODE='P0001'; END IF;
  IF item.pending_version_id IS NOT NULL AND
    (item.category<>p_item->>'category' OR item.unit_id IS DISTINCT FROM (p_item->>'unit_id')::uuid)
  THEN RAISE EXCEPTION 'Material has a pending upload' USING ERRCODE='P0001'; END IF;
  SELECT * INTO version FROM public.resource_versions WHERE id=item.active_version_id;
  IF p_permission IS NOT NULL AND version.status='ready'
    AND version.permission - 'actor' - 'recorded_at' IS DISTINCT FROM p_permission THEN
    UPDATE public.resource_versions SET permission=p_permission || jsonb_build_object('actor',p_actor,'recorded_at',now()) WHERE id=version.id;
  END IF;
  IF (p_item->>'cancel_publish')::boolean THEN
    UPDATE public.resource_versions SET publish_requested=false WHERE id=item.pending_version_id;
  END IF;
  UPDATE public.resources SET
    subject_id=(p_item->>'subject_id')::uuid,unit_id=(p_item->>'unit_id')::uuid,
    category=p_item->>'category',title=p_item->>'title',description=p_item->>'description',
    requires_subscription=(p_item->>'requires_subscription')::boolean,is_ai_enabled=(p_item->>'is_ai_enabled')::boolean,
    status=p_item->>'status',distribution_approved=coalesce((p_permission->>'approved')::boolean,distribution_approved),
    distribution_permission=coalesce(p_permission->>'statement',distribution_permission),
    source_attribution=coalesce(p_permission->>'attribution',source_attribution),updated_at=now()
  WHERE id=p_id;
  INSERT INTO public.learning_audit_logs(actor,action,entity_type,entity_id)
  VALUES(p_actor,'edit-material','resources',p_id);
END $$;

REVOKE ALL ON FUNCTION public.ensure_chapter_coverage(),public.stage_chapter_material(text,uuid,jsonb,jsonb,text),
  public.queue_chapter_material(text,uuid,text),public.edit_chapter_material(text,jsonb,jsonb,text)
FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.stage_chapter_material(text,uuid,jsonb,jsonb,text),
  public.queue_chapter_material(text,uuid,text),public.edit_chapter_material(text,jsonb,jsonb,text)
TO service_role;

CREATE FUNCTION public.claim_resource_job(p_worker text,p_mimes text[]) RETURNS SETOF public.resource_jobs LANGUAGE plpgsql SET search_path='' AS $$
DECLARE picked uuid; BEGIN
 INSERT INTO public.worker_heartbeats(id,supported_mimes) VALUES(p_worker,p_mimes) ON CONFLICT(id) DO UPDATE SET last_seen_at=now(),supported_mimes=EXCLUDED.supported_mimes;
 UPDATE public.resource_jobs SET status='failed',error='Worker lease expired. Retry from the admin panel.',lease_token=NULL WHERE status='processing' AND lease_expires_at<now() AND attempts>=3;
 SELECT j.id INTO picked FROM public.resource_jobs j JOIN public.resource_versions v ON v.id=j.version_id JOIN public.resources r ON r.id=v.resource_id
 WHERE (j.status='queued' OR (j.status='processing' AND j.lease_expires_at<now())) AND j.attempts<3 AND v.mime_type=ANY(p_mimes) AND r.pending_version_id=v.id AND r.status<>'archived'
 ORDER BY j.created_at FOR UPDATE OF j SKIP LOCKED LIMIT 1;
 IF picked IS NULL THEN RETURN; END IF;
 RETURN QUERY UPDATE public.resource_jobs SET status='processing',attempts=attempts+1,lease_token=gen_random_uuid(),lease_expires_at=now()+interval '15 minutes',worker_id=p_worker,updated_at=now() WHERE id=picked RETURNING *;
 UPDATE public.resource_versions SET status='processing' WHERE id=(SELECT version_id FROM public.resource_jobs WHERE id=picked);
END $$;


CREATE OR REPLACE FUNCTION public.claim_resource_job(p_worker text) RETURNS SETOF public.resource_jobs
LANGUAGE sql SET search_path='' AS $$
 SELECT * FROM public.claim_resource_job(p_worker,ARRAY['application/pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation'])
$$;
REVOKE ALL ON FUNCTION public.claim_resource_job(text,text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_resource_job(text,text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_resource_job(p_job uuid,p_lease uuid,p_pages jsonb,p_chunks jsonb,p_warnings text,p_checksum text) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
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
 IF v.permission IS NULL THEN
   UPDATE public.resources SET active_version_id=v.id,pending_version_id=NULL,updated_at=now() WHERE id=r.id;
 ELSE
   UPDATE public.resources SET active_version_id=v.id,pending_version_id=NULL,updated_at=now(),
     file_kind=CASE v.mime_type
       WHEN 'application/pdf' THEN 'pdf'
       WHEN 'application/vnd.ms-powerpoint' THEN 'ppt'
       WHEN 'image/jpeg' THEN 'jpeg'
       WHEN 'image/png' THEN 'png'
       ELSE 'pptx' END,
     distribution_approved=(v.permission->>'approved')::boolean,
     distribution_permission=v.permission->>'statement',source_attribution=v.permission->>'attribution',
     status=CASE
       WHEN r.status='published' THEN 'published'
       WHEN v.publish_requested AND (v.permission->>'approved')::boolean
         AND EXISTS (SELECT 1 FROM public.units u JOIN public.subjects s ON s.id=u.subject_id
           WHERE u.id=r.unit_id AND u.subject_id=r.subject_id AND u.status='published' AND s.status='published')
       THEN 'published'
       ELSE 'draft' END
   WHERE id=r.id;
 END IF;
 UPDATE public.resource_versions SET publish_requested=false WHERE id=v.id;
 UPDATE public.resource_jobs SET status='ready',lease_token=NULL,lease_expires_at=NULL,error='' WHERE id=j.id;
END $$;
