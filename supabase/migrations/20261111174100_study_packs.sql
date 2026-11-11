CREATE TABLE public.study_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  manifest jsonb NOT NULL,
  results jsonb NOT NULL DEFAULT '{}',
  lease_id uuid,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX study_packs_owner_created ON public.study_packs(user_id, created_at DESC);
ALTER TABLE public.study_packs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.study_packs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.study_packs TO service_role;

-- Return coverage metadata and a bounded, ordered sample for already authorised versions.
CREATE FUNCTION public.study_pack_evidence(p_versions uuid[], p_part integer, p_parts integer, p_limit integer)
RETURNS TABLE(version_id uuid, indexed_pages integer, chunks integer, passages jsonb)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH indexed AS (
    SELECT c.*, ntile(greatest(1, least(p_parts, 10))) OVER (
      PARTITION BY c.version_id ORDER BY c.page_number, c.chunk_index
    ) AS part
    FROM public.document_chunks c WHERE c.version_id = ANY(p_versions)
  ), coverage AS (
    SELECT i.version_id, count(DISTINCT i.page_number)::integer AS pages
    FROM indexed i GROUP BY i.version_id
  ), numbered AS (
    SELECT i.*,
      row_number() OVER (PARTITION BY i.version_id ORDER BY i.page_number, i.chunk_index) AS pos,
      count(*) OVER (PARTITION BY i.version_id) AS total
    FROM indexed i WHERE i.part = p_part
  ), sampled AS (
    SELECT n.version_id, max(n.total)::integer AS total,
      jsonb_agg(jsonb_build_object('resource_id', n.resource_id, 'version_id', n.version_id,
        'page_number', n.page_number, 'content', left(n.content, 2200), 'truncated', length(n.content) > 2200)
        ORDER BY n.pos)
        FILTER (WHERE n.pos = ANY (ARRAY(
          SELECT 1 + round(k * (n.total - 1)::numeric / greatest(1, least(p_limit, 40) - 1))::bigint
          FROM generate_series(0, least(p_limit, 40) - 1) AS k
        ))) AS passages
    FROM numbered n GROUP BY n.version_id
  )
  SELECT c.version_id, c.pages, coalesce(s.total, 0), coalesce(s.passages, '[]'::jsonb)
  FROM coverage c LEFT JOIN sampled s ON s.version_id = c.version_id
$$;
REVOKE ALL ON FUNCTION public.study_pack_evidence(uuid[],integer,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.study_pack_evidence(uuid[],integer,integer,integer) TO service_role;
