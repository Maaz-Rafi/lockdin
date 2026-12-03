CREATE OR REPLACE FUNCTION lockdin_private.battle_source_current(p_subject uuid,p_chapter uuid,p_source jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.subjects WHERE id=p_subject AND status='published')
 AND EXISTS(SELECT 1 FROM public.units WHERE id=p_chapter AND subject_id=p_subject AND status='published')
 AND CASE
  WHEN p_source->>'kind'='uploaded-bank' OR p_source->>'id'='uploaded-bank' THEN true
  WHEN p_source->>'version' IS NULL THEN EXISTS(
    SELECT 1 FROM public.topics WHERE id::text=p_source->>'id' AND unit_id=p_chapter AND status='published')
  ELSE EXISTS(SELECT 1 FROM public.resources r JOIN public.resource_versions v ON v.id=r.active_version_id
   WHERE r.id=p_source->>'id' AND r.subject_id=p_subject AND r.unit_id=p_chapter AND r.status='published'
   AND r.preview_enabled AND r.distribution_approved AND btrim(r.distribution_permission)<>'' AND r.is_ai_enabled
   AND v.id::text=p_source->>'version' AND v.status='ready')
 END
$$;
