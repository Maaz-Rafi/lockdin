CREATE FUNCTION public.student_display_name(full_name text, nickname text, email text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
  SELECT left(coalesce((
    SELECT btrim(candidate)
    FROM unnest(ARRAY[full_name,nickname]) WITH ORDINALITY AS names(candidate,priority)
    WHERE btrim(candidate) <> '' AND candidate NOT LIKE '%@%'
      AND lower(btrim(candidate)) NOT IN ('student','verified student','approved student','member')
      AND lower(btrim(candidate)) IS DISTINCT FROM lower(split_part(email,'@',1))
    ORDER BY priority LIMIT 1
  ),'Member'),100)
$$;
REVOKE ALL ON FUNCTION public.student_display_name(text,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.student_display_name(text,text,text) TO service_role;

WITH google_names AS (
  SELECT DISTINCT ON (i.user_id) i.user_id,
    coalesce(nullif(btrim(i.identity_data->>'full_name'),''),nullif(btrim(i.identity_data->>'name'),'')) AS name
  FROM auth.identities i JOIN public.profiles p ON p.id=i.user_id
  WHERE i.provider='google' AND i.identity_data->>'email_verified'='true'
    AND lower(i.identity_data->>'email')=lower(p.email)
  ORDER BY i.user_id,i.updated_at DESC NULLS LAST
)
UPDATE public.profiles p SET full_name=left(g.name,100)
FROM google_names g WHERE g.user_id=p.id
  AND public.student_display_name(g.name,NULL,p.email)<>'Member'
  AND p.full_name IS DISTINCT FROM left(g.name,100);

CREATE OR REPLACE FUNCTION public.student_xp_leaderboard(p_student uuid)
RETURNS TABLE(rank bigint,nickname text,xp bigint,own boolean)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH totals AS (
    SELECT p.id,public.student_display_name(p.full_name,p.nickname,p.email) AS nickname,sum(a.points) AS xp
    FROM public.profiles p JOIN public.student_xp_awards a ON a.student_id=p.id AND a.revoked_at IS NULL
    WHERE p.is_public AND p.role='student' AND p.status='approved'
    GROUP BY p.id
  ), ranked AS (
    SELECT rank() OVER (ORDER BY xp DESC) AS position,nickname,xp,id FROM totals
  )
  SELECT position,nickname,xp,id=p_student FROM ranked ORDER BY position,lower(nickname),id LIMIT 100
$$;
UPDATE public.community_posts c SET display_name=public.student_display_name(p.full_name,p.nickname,p.email)
FROM public.profiles p WHERE p.id=c.author_id;
UPDATE public.community_replies c SET display_name=public.student_display_name(p.full_name,p.nickname,p.email)
FROM public.profiles p WHERE p.id=c.author_id;
CREATE OR REPLACE FUNCTION lockdin_private.battle_player_name(p_student uuid,p_fallback text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT coalesce((SELECT nullif(public.student_display_name(p.full_name,p.nickname,p.email),'Member')
    FROM public.profiles p WHERE p.id=p_student),p_fallback)
$$;
