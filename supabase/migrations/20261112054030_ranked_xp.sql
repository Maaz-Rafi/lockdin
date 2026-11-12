ALTER TABLE public.community_posts ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.quiz_arena_requests ADD COLUMN submitted_answers jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN completed_score integer CHECK (completed_score >= 0),
  ADD COLUMN completed_at timestamptz;

CREATE TABLE public.student_xp_awards (
  kind text NOT NULL CHECK (kind IN ('doubt_asked','doubt_solved','quiz')),
  source_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  points integer NOT NULL CHECK (points > 0),
  revoked_at timestamptz,
  PRIMARY KEY (kind,source_id,student_id)
);
CREATE UNIQUE INDEX student_xp_doubt_idx ON public.student_xp_awards(kind,source_id) WHERE kind<>'quiz';
CREATE INDEX student_xp_active_idx ON public.student_xp_awards(student_id) INCLUDE(points) WHERE revoked_at IS NULL;
ALTER TABLE public.student_xp_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_xp_awards FROM public,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.student_xp_awards TO service_role;

CREATE FUNCTION lockdin_private.sync_doubt_xp() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE solver uuid;
DECLARE day_start timestamptz;
BEGIN
  IF NEW.kind <> 'doubt' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' AND NEW.author_id IS NOT NULL AND NEW.status = 'published' THEN
    day_start := date_trunc('day', NEW.created_at AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.author_id::text || ':' ||
      (NEW.created_at AT TIME ZONE 'Asia/Kolkata')::date::text, 77314));
    IF (SELECT count(*) FROM public.student_xp_awards a JOIN public.community_posts p ON p.id=a.source_id
      WHERE a.kind='doubt_asked' AND a.student_id=NEW.author_id AND p.author_id=NEW.author_id
        AND p.created_at>=day_start AND p.created_at<day_start+interval '24 hours') < 3 THEN
      INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
      VALUES ('doubt_asked',NEW.id,NEW.author_id,20);
    END IF;
  END IF;
  IF NEW.deleted_at IS NOT NULL OR NEW.status <> 'published' THEN
    UPDATE public.student_xp_awards SET revoked_at=now()
      WHERE kind='doubt_asked' AND source_id=NEW.id AND revoked_at IS NULL;
  END IF;
  IF NEW.deleted_at IS NULL AND NEW.status='published' AND NEW.resolved AND NEW.author_id IS NOT NULL THEN
    SELECT author_id INTO solver FROM public.community_replies WHERE post_id=NEW.id AND id=NEW.accepted_id
      AND author_id<>NEW.author_id AND content IS NOT NULL;
  END IF;
  IF solver IS NULL THEN
    UPDATE public.student_xp_awards SET revoked_at=now()
      WHERE kind='doubt_solved' AND source_id=NEW.id AND revoked_at IS NULL;
  ELSE
    INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
      VALUES ('doubt_solved',NEW.id,solver,100)
      ON CONFLICT(kind,source_id) WHERE kind<>'quiz' DO UPDATE SET student_id=excluded.student_id,revoked_at=NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER sync_doubt_xp AFTER INSERT OR UPDATE OF accepted_id,resolved,deleted_at,status ON public.community_posts
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.sync_doubt_xp();

CREATE FUNCTION lockdin_private.require_live_discussion() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.community_posts WHERE id=NEW.post_id AND status='published' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Discussion not found.'; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER require_live_discussion_reply BEFORE INSERT ON public.community_replies
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.require_live_discussion();
CREATE TRIGGER require_live_discussion_like BEFORE INSERT ON public.community_likes
  FOR EACH ROW EXECUTE FUNCTION lockdin_private.require_live_discussion();

INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
SELECT 'doubt_asked',id,author_id,20 FROM (
  SELECT p.*,row_number() OVER(PARTITION BY author_id,(created_at AT TIME ZONE 'Asia/Kolkata')::date
    ORDER BY created_at,id) AS daily_order
  FROM public.community_posts p WHERE kind='doubt' AND status='published' AND author_id IS NOT NULL
) eligible WHERE daily_order<=3;
INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
SELECT 'doubt_solved',p.id,r.author_id,100 FROM public.community_posts p
JOIN public.community_replies r ON r.id=p.accepted_id AND r.post_id=p.id
WHERE p.kind='doubt' AND p.status='published' AND p.resolved AND p.author_id<>r.author_id AND r.content IS NOT NULL;

CREATE FUNCTION public.score_quiz_arena(p_student uuid,p_request uuid,p_index integer,p_option integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE saved public.quiz_arena_requests;
DECLARE questions jsonb;
DECLARE total integer;
DECLARE score integer;
BEGIN
  SELECT * INTO saved FROM public.quiz_arena_requests
    WHERE student_id=p_student AND request_id=p_request FOR UPDATE;
  IF NOT FOUND OR saved.result IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='Quiz not found.'; END IF;
  IF NOT saved.free AND NOT EXISTS(SELECT 1 FROM public.subscription_entitlements WHERE student_id=p_student
    AND revoked_at IS NULL AND starts_at<=now() AND expires_at>now()) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='An active subscription is required.';
  END IF;
  questions := saved.result->'questions';
  total := jsonb_array_length(questions);
  IF p_index IS NOT NULL THEN
    IF p_index<0 OR p_index>=total OR p_option IS NULL OR p_option<0 OR p_option>=jsonb_array_length(questions->p_index->'options') THEN
      RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Choose a valid question and answer.';
    END IF;
    IF NOT (saved.submitted_answers ? p_index::text) AND saved.completed_at IS NULL THEN
      UPDATE public.quiz_arena_requests SET submitted_answers = submitted_answers || jsonb_build_object(p_index::text,p_option)
        WHERE student_id=p_student AND request_id=p_request RETURNING * INTO saved;
    END IF;
    RETURN jsonb_build_object('choice',saved.submitted_answers->p_index::text);
  END IF;
  IF saved.completed_at IS NOT NULL THEN
    RETURN jsonb_build_object('score',saved.completed_score,'total',total,'xp',saved.completed_score*10);
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(saved.submitted_answers)) <> total THEN
    RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='Answer every question before finishing.';
  END IF;
  SELECT count(*) INTO score FROM jsonb_array_elements(questions) WITH ORDINALITY q(question,position)
  WHERE (question->>'correctIndex')::integer=(saved.submitted_answers->>((position-1)::text))::integer;
  UPDATE public.quiz_arena_requests SET completed_at=now(),completed_score=score
    WHERE student_id=p_student AND request_id=p_request;
  IF score>0 THEN
    INSERT INTO public.student_xp_awards(kind,source_id,student_id,points)
      VALUES ('quiz',p_request,p_student,score*10);
  END IF;
  RETURN jsonb_build_object('score',score,'total',total,'xp',score*10);
END $$;

CREATE FUNCTION public.student_xp_total(p_student uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce(sum(points),0) FROM public.student_xp_awards WHERE student_id=p_student AND revoked_at IS NULL
$$;
CREATE FUNCTION public.student_xp_leaderboard(p_student uuid)
RETURNS TABLE(rank bigint,nickname text,xp bigint,own boolean)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH totals AS (
    SELECT p.id,coalesce(nullif(trim(p.nickname),''),'Student') AS nickname,sum(a.points) AS xp
    FROM public.profiles p JOIN public.student_xp_awards a ON a.student_id=p.id AND a.revoked_at IS NULL
    WHERE p.is_public AND p.role='student' AND p.status='approved'
    GROUP BY p.id
  ), ranked AS (
    SELECT rank() OVER (ORDER BY xp DESC) AS position,nickname,xp,id FROM totals
  )
  SELECT position,nickname,xp,id=p_student FROM ranked ORDER BY position,lower(nickname),id LIMIT 100
$$;

REVOKE ALL ON FUNCTION lockdin_private.sync_doubt_xp(),lockdin_private.require_live_discussion(),
  public.score_quiz_arena(uuid,uuid,integer,integer),public.student_xp_total(uuid),public.student_xp_leaderboard(uuid)
  FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.score_quiz_arena(uuid,uuid,integer,integer),
  public.student_xp_total(uuid),public.student_xp_leaderboard(uuid) TO service_role;
