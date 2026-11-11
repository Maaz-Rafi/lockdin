ALTER TABLE public.study_chat_messages
  ADD COLUMN request_id uuid,
  ADD COLUMN validated_result jsonb;

CREATE UNIQUE INDEX study_chat_request_role
  ON public.study_chat_messages(request_id,role) WHERE request_id IS NOT NULL;

-- Returns a bounded candidate set per authorised version. The application
-- checks source access before calling this private retrieval function.
CREATE FUNCTION public.study_passages(p_versions uuid[], p_question text, p_overview boolean)
RETURNS TABLE(id uuid,resource_id text,version_id uuid,page_number integer,content text,score real)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH terms AS (
    SELECT to_tsquery('english',coalesce(string_agg(quote_literal(term),' | '),''))
    AS query FROM (
      SELECT unnest(tsvector_to_array(to_tsvector('english',left(p_question,1200)))) AS term
      LIMIT 24
    ) lexemes
  ), scored AS (
    SELECT c.id,c.resource_id,c.version_id,c.page_number,c.chunk_index,
      CASE WHEN p_overview THEN 0::real ELSE ts_rank_cd(c.search_vector,t.query) END AS score,
      ntile(4) OVER (PARTITION BY c.version_id ORDER BY c.page_number,c.chunk_index) AS band
    FROM public.document_chunks c CROSS JOIN terms t
    WHERE c.version_id=ANY(p_versions)
  ), candidates AS (
    SELECT s.*,
      row_number() OVER (PARTITION BY s.version_id,s.band ORDER BY
        CASE WHEN s.band=4 THEN -s.page_number ELSE s.page_number END,
        CASE WHEN s.band=4 THEN -s.chunk_index ELSE s.chunk_index END) AS sample,
      row_number() OVER (PARTITION BY s.version_id ORDER BY s.score DESC,s.page_number,s.chunk_index) AS rank
    FROM scored s
  )
  SELECT c.id,c.resource_id,c.version_id,c.page_number,left(d.content,1800),c.score
  FROM candidates c JOIN public.document_chunks d ON d.id=c.id
  WHERE c.sample=1 OR (c.rank<=4 AND c.score>0)
  ORDER BY c.version_id,c.score DESC,c.page_number,c.chunk_index
$$;
REVOKE ALL ON FUNCTION public.study_passages(uuid[],text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.study_passages(uuid[],text,boolean) TO service_role;
