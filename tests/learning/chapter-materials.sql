BEGIN;
DO $$
DECLARE
  subject uuid := '11111111-0000-0000-0000-000000000001';
  chapter uuid := '22222222-0000-0000-0000-000000000001';
  file uuid := 'a1000000-0000-0000-0000-000000000001';
  next_file uuid := 'a1000000-0000-0000-0000-000000000002';
  owner text := 'isolated owner';
  item jsonb;
  rights jsonb := '{"approved":true,"download":false,"statement":"Isolated permission","attribution":""}';
  job public.resource_jobs;
  resource public.resources;
  pages jsonb := '[{"page_number":1,"width":100,"height":120,"object_path":"synthetic/0001.jpg"}]';
BEGIN
  UPDATE public.units SET status='archived' WHERE id=chapter;
  UPDATE public.units SET status='published' WHERE id=chapter;
  IF (SELECT count(*) FROM public.topics WHERE unit_id=chapter AND chapter_coverage)<>1
     OR (SELECT count(*) FROM public.topics WHERE unit_id=chapter AND NOT chapter_coverage)<>2
  THEN RAISE EXCEPTION 'Republish did not preserve old topics and add whole chapter'; END IF;
  item := jsonb_build_object('subject_id',subject,'unit_id',chapter,'title','First material',
    'category','premium_lockdin','file_kind','png','file_name','note.png','file_size',100,
    'mime_type','image/png','publish_requested',true,'is_ai_enabled',true);
  PERFORM public.stage_chapter_material(file::text,file,item,rights,owner);
  PERFORM public.stage_chapter_material(file::text,file,item,rights,owner);
  IF (SELECT status FROM public.resources WHERE id=file::text)<>'draft'
  THEN RAISE EXCEPTION 'Incomplete file was published'; END IF;
  PERFORM public.queue_chapter_material(file::text,file,owner);
  PERFORM public.queue_chapter_material(file::text,file,owner);
  IF (SELECT count(*) FROM public.resource_jobs WHERE version_id=file)<>1
  THEN RAISE EXCEPTION 'Retry duplicated job'; END IF;
  IF EXISTS (SELECT 1 FROM public.claim_resource_job('old-worker'))
  THEN RAISE EXCEPTION 'Old worker could claim PNG'; END IF;
  SELECT * INTO job FROM public.claim_resource_job('compatible-worker',ARRAY['image/png']);
  IF job.version_id IS DISTINCT FROM file THEN RAISE EXCEPTION 'PNG was not claimed'; END IF;
  PERFORM public.complete_resource_job(job.id,job.lease_token,pages,'[]','','checksum');
  SELECT * INTO resource FROM public.resources WHERE id=file::text;
  IF resource.status<>'published' OR resource.active_version_id IS DISTINCT FROM file
  THEN RAISE EXCEPTION 'Ready file did not publish'; END IF;
  IF (SELECT permission->>'actor' FROM public.resource_versions WHERE id=file)<>owner
  THEN RAISE EXCEPTION 'Version permission lacks administrator attribution'; END IF;

  item := item || jsonb_build_object('expected_update',resource.updated_at,'file_name','new.png');
  PERFORM public.stage_chapter_material(file::text,next_file,item,rights,owner);
  PERFORM public.queue_chapter_material(file::text,next_file,owner);
  SELECT * INTO resource FROM public.resources WHERE id=file::text;
  IF resource.active_version_id IS DISTINCT FROM file THEN RAISE EXCEPTION 'Replacement removed previous active version'; END IF;
  PERFORM public.edit_chapter_material(file::text,
    to_jsonb(resource) || jsonb_build_object('status','draft','cancel_publish',true,'expected_update',resource.updated_at),
    NULL,owner);
  SELECT * INTO job FROM public.claim_resource_job('compatible-worker',ARRAY['image/png']);
  PERFORM public.complete_resource_job(job.id,job.lease_token,
    jsonb_set(pages,'{0,object_path}','"synthetic/replacement.jpg"'),'[]','','checksum');
  IF (SELECT status FROM public.resources WHERE id=file::text)<>'draft'
  THEN RAISE EXCEPTION 'Worker republished an explicitly unpublished material'; END IF;
  IF has_function_privilege('authenticated','public.stage_chapter_material(text,uuid,jsonb,jsonb,text)','EXECUTE')
    OR has_function_privilege('anon','public.claim_resource_job(text,text[])','EXECUTE')
  THEN RAISE EXCEPTION 'Material management RPC exposed'; END IF;
END $$;
ROLLBACK;
SELECT 'chapter materials, version permissions, offline queue, idempotency, worker format compatibility, and publication cancellation passed' AS result;
