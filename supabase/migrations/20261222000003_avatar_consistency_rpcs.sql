-- Stage 2: Include canonical approved profile avatar display fields in student_xp_leaderboard
-- without exposing user_id, email, or moderation-rejected photos.

DROP FUNCTION IF EXISTS public.student_xp_leaderboard(uuid);

CREATE FUNCTION public.student_xp_leaderboard(p_student uuid)
RETURNS TABLE(
  rank bigint,
  nickname text,
  xp bigint,
  own boolean,
  avatar_seed text,
  avatar_key text,
  avatar_url text,
  avatar_status text
)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH totals AS (
    SELECT
      p.id,
      public.student_display_name(p.full_name, p.nickname, p.email) AS nickname,
      sum(a.points) AS xp,
      md5(p.id::text) AS avatar_seed,
      p.avatar_key,
      CASE WHEN p.avatar_status = 'approved' THEN p.avatar_url ELSE NULL END AS avatar_url,
      coalesce(p.avatar_status, 'preset') AS avatar_status
    FROM public.profiles p
    JOIN public.student_xp_awards a ON a.student_id = p.id AND a.revoked_at IS NULL
    WHERE p.is_public AND p.role = 'student' AND p.status = 'approved'
    GROUP BY p.id
  ), ranked AS (
    SELECT
      rank() OVER (ORDER BY xp DESC) AS position,
      nickname,
      xp,
      id,
      avatar_seed,
      avatar_key,
      avatar_url,
      avatar_status
    FROM totals
  )
  SELECT
    position,
    nickname,
    xp,
    id = p_student,
    avatar_seed,
    avatar_key,
    avatar_url,
    avatar_status
  FROM ranked
  ORDER BY position, lower(nickname), id
  LIMIT 100
$$;

REVOKE ALL ON FUNCTION public.student_xp_leaderboard(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.student_xp_leaderboard(uuid) TO service_role;
