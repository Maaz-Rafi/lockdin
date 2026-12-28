-- Checks the XP rules on a throwaway local database and rolls everything back. Never run it on production.
-- psql <local database> -v ON_ERROR_STOP=1 -f tests/learning/xp-pots-local.sql
BEGIN;
CREATE TEMP TABLE kid(n int PRIMARY KEY, id uuid DEFAULT gen_random_uuid());
INSERT INTO kid(n) SELECT generate_series(1,8);
INSERT INTO auth.users(id,email) SELECT id,'xp'||n||'@example.test' FROM kid;
INSERT INTO public.profiles(id,email,status,full_name) SELECT id,'xp'||n||'@example.test','approved','Kid '||n FROM kid
  ON CONFLICT (id) DO UPDATE SET status='approved';
-- Old XP, from before the new rules.
INSERT INTO public.student_xp_awards(kind,source_id,student_id,points,created_at) SELECT 'mission',gen_random_uuid(),id,CASE WHEN n=8 THEN 10 ELSE 500 END,NULL FROM kid;

CREATE FUNCTION pg_temp.k(int) RETURNS uuid LANGUAGE sql AS 'SELECT id FROM kid WHERE n=$1';
CREATE FUNCTION pg_temp.is(what text, got anyelement, want anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF got IS DISTINCT FROM want THEN RAISE EXCEPTION '%: got %, wanted %',what,got,want; END IF; RAISE NOTICE 'ok %',what; END $$;
CREATE FUNCTION pg_temp.duel(a int, b int, level text DEFAULT 'medium') RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE r uuid; BEGIN
  INSERT INTO public.ranked_battles(host,guest,request_id,subject_id,difficulty,question_count,timer,visibility,arena_v2)
    SELECT pg_temp.k(a),pg_temp.k(b),gen_random_uuid(),id,level,5,30,'public',true FROM public.subjects LIMIT 1 RETURNING id INTO r;
  UPDATE public.ranked_battles SET status='active',starts_at=now() WHERE id=r; RETURN r; END $$;
CREATE FUNCTION pg_temp.settle(r uuid, a int, b int, how text DEFAULT 'completed', win int DEFAULT 0) RETURNS void LANGUAGE sql AS $$
  UPDATE public.ranked_battles SET status=how,host_score=a*100,guest_score=b*100,
    winner=CASE WHEN win=1 THEN host WHEN win=2 THEN guest WHEN a>b THEN host WHEN b>a THEN guest END WHERE id=r $$;
CREATE FUNCTION pg_temp.xp(int) RETURNS bigint LANGUAGE sql AS 'SELECT public.student_xp_total(pg_temp.k($1))';
CREATE FUNCTION pg_temp.room(n int, level text DEFAULT 'medium') RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE r uuid; BEGIN
  INSERT INTO public.group_battle_rooms(room_code,host_id,subject_id,difficulty,question_count,request_id,status)
    SELECT 'AAAAA'||(2+floor(random()*7))::int,pg_temp.k(1),id,level,5,gen_random_uuid(),'preparing' FROM public.subjects LIMIT 1 RETURNING id INTO r;
  INSERT INTO public.group_battle_participants(room_id,user_id,is_host) SELECT r,id,kid.n=1 FROM kid WHERE kid.n<=room.n; RETURN r; END $$;
CREATE FUNCTION pg_temp.play(r uuid, scores int[], rights int[]) RETURNS void LANGUAGE sql AS $$
  UPDATE public.group_battle_participants p SET score=scores[n],correct_count=rights[n] FROM kid WHERE p.room_id=r AND p.user_id=kid.id $$;
CREATE FUNCTION pg_temp.net(r uuid) RETURNS int[] LANGUAGE sql AS
  'SELECT array_agg(xp_awarded ORDER BY n) FROM public.group_battle_participants p JOIN kid ON kid.id=p.user_id WHERE room_id=$1';

DO $$ DECLARE r uuid; q uuid; ok boolean; BEGIN
  -- 1v1
  r := pg_temp.duel(1,2);
  PERFORM pg_temp.is('both put 25 in', ARRAY[pg_temp.xp(1),pg_temp.xp(2)], ARRAY[475,475]::bigint[]);
  PERFORM pg_temp.settle(r,4,2);
  PERFORM pg_temp.is('winner takes 50, right answers pay 4', ARRAY[pg_temp.xp(1),pg_temp.xp(2)], ARRAY[541,483]::bigint[]);
  r := pg_temp.duel(1,2,'hard'); PERFORM pg_temp.settle(r,3,3);
  PERFORM pg_temp.is('a tie gives the 25 back', ARRAY[pg_temp.xp(1),pg_temp.xp(2)], ARRAY[559,501]::bigint[]);
  r := pg_temp.duel(2,1); PERFORM pg_temp.settle(r,1,0,'forfeited',2);
  PERFORM pg_temp.is('leaving loses the 25', ARRAY[pg_temp.xp(1),pg_temp.xp(2)], ARRAY[584,480]::bigint[]);
  r := pg_temp.duel(1,2);
  PERFORM pg_temp.is('the fourth fight of the day is for fun', (SELECT stake FROM public.ranked_battles WHERE id=r), 0);
  PERFORM pg_temp.settle(r,5,0);
  PERFORM pg_temp.is('for fun moves nothing but right answers', ARRAY[pg_temp.xp(1),pg_temp.xp(2)], ARRAY[604,480]::bigint[]);
  BEGIN r := pg_temp.duel(1,8); ok := false; EXCEPTION WHEN invalid_parameter_value THEN ok := true; END;
  PERFORM pg_temp.is('10 XP cannot enter', ok, true);
  FOR i IN 3..4 LOOP r := pg_temp.duel(2,i); PERFORM pg_temp.settle(r,0,1); END LOOP;
  r := pg_temp.duel(2,5);
  PERFORM pg_temp.is('100 lost in a day is the end', (SELECT stake FROM public.ranked_battles WHERE id=r), 0);
END $$;
DO $$ DECLARE r uuid; post uuid; reply uuid; ok boolean; i int; total bigint; BEGIN
  DELETE FROM public.student_xp_awards WHERE student_id IN (SELECT id FROM kid) AND kind IN ('battle');
  -- Group
  BEGIN r := pg_temp.room(3); UPDATE public.group_battle_rooms SET status='active' WHERE id=r; ok := false;
  EXCEPTION WHEN invalid_parameter_value THEN ok := true; END;
  PERFORM pg_temp.is('three players cannot start', ok, true);
  r := pg_temp.room(4); UPDATE public.group_battle_rooms SET status='active' WHERE id=r;
  PERFORM pg_temp.play(r, ARRAY[500,300,200,0], ARRAY[4,3,2,0]);
  PERFORM public.finalize_group_battle(r);
  PERFORM pg_temp.is('four players: 100 goes 70 and 30', pg_temp.net(r), ARRAY[70-25+16, 30-25+12, -25+8, -25]);
  PERFORM pg_temp.is('total matches the room', pg_temp.xp(4), 475::bigint);
  PERFORM public.finalize_group_battle(r);
  PERFORM pg_temp.is('settling twice changes nothing', pg_temp.xp(4), 475::bigint);
  r := pg_temp.room(7,'easy'); UPDATE public.group_battle_rooms SET status='active' WHERE id=r;
  PERFORM pg_temp.play(r, ARRAY[100,100,300,250,0,90,0], ARRAY[1,1,2,2,0,1,0]);
  PERFORM public.finalize_group_battle(r);
  PERFORM pg_temp.is('seven players: 175 goes 106, 52, 17 and a tie shares third', (SELECT sum(xp_awarded-answer_xp)::int FROM public.group_battle_participants WHERE room_id=r), 0);
  PERFORM pg_temp.is('places', (pg_temp.net(r))[3:4], ARRAY[106-25+4, 52-25+4]);
  PERFORM pg_temp.is('tied third shares 17', (pg_temp.net(r))[1]+(pg_temp.net(r))[2], 17-50+4);
  r := pg_temp.room(5); UPDATE public.group_battle_rooms SET status='active' WHERE id=r;
  PERFORM public.finalize_group_battle(r);
  PERFORM pg_temp.is('nobody right: everyone gets it back', pg_temp.net(r), ARRAY[0,0,0,0,0]);
  r := pg_temp.room(5); UPDATE public.group_battle_participants SET last_seen_at=now()-interval '9 minutes' WHERE room_id=r AND user_id=pg_temp.k(5);
  UPDATE public.group_battle_rooms SET status='active' WHERE id=r;
  PERFORM pg_temp.is('someone who left the page pays nothing', (SELECT array_agg(stake ORDER BY n) FROM public.group_battle_participants JOIN kid ON id=user_id WHERE room_id=r), ARRAY[25,25,25,25,0]);
  PERFORM pg_temp.play(r, ARRAY[0,0,0,0,900], ARRAY[0,0,0,1,5]);
  UPDATE public.group_battle_rooms SET round_deadline_at=now()-interval '6 minutes' WHERE id=r;
  PERFORM public.close_stale_group_battles();
  PERFORM pg_temp.is('an abandoned room is settled, only players in the pot win it', pg_temp.net(r), ARRAY[-25,-25,-25,79,20]);

  -- Right answers stop at 300 a day
  total := pg_temp.xp(6);
  FOR i IN 1..30 LOOP PERFORM public.award_answer_xp(pg_temp.k(6), gen_random_uuid(), 15); END LOOP;
  PERFORM pg_temp.is('300 a day for right answers', (SELECT sum(answers)::int FROM public.student_xp_awards WHERE student_id=pg_temp.k(6)), 300);
  r := gen_random_uuid();
  PERFORM pg_temp.is('the same question pays once', public.award_answer_xp(pg_temp.k(3),r,15)*100+public.award_answer_xp(pg_temp.k(3),r,15), 1500);

  -- Doubts
  total := pg_temp.xp(3);
  FOR i IN 1..7 LOOP
    INSERT INTO public.community_posts(kind,subject_id,author_id,display_name,title,content,status)
      SELECT 'doubt',id,pg_temp.k(7),'Kid','t','c','published' FROM public.subjects LIMIT 1 RETURNING id INTO post;
    INSERT INTO public.community_replies(post_id,author_id,display_name,content) VALUES (post,pg_temp.k(3),'Kid','a') RETURNING id INTO reply;
    UPDATE public.community_posts SET accepted_id=reply,resolved=true WHERE id=post;
  END LOOP;
  PERFORM pg_temp.is('five accepted answers a day at 60', pg_temp.xp(3)-total, 300::bigint);
  PERFORM pg_temp.is('three doubts a day at 5', (SELECT sum(points)::int FROM public.student_xp_awards WHERE student_id=pg_temp.k(7) AND kind='doubt_asked'), 15);
  SELECT source_id INTO post FROM public.student_xp_awards WHERE student_id=pg_temp.k(3) AND kind='doubt_solved' LIMIT 1;
  INSERT INTO public.community_replies(post_id,author_id,display_name,content) VALUES (post,pg_temp.k(4),'Kid','b') RETURNING id INTO reply;
  UPDATE public.community_posts SET accepted_id=reply WHERE id=post;
  PERFORM pg_temp.is('changing the accepted answer moves the XP', ARRAY[pg_temp.xp(3)-total, (SELECT points FROM public.student_xp_awards WHERE source_id=post AND kind='doubt_solved' AND student_id=pg_temp.k(4))], ARRAY[240,60]::bigint[]);
  UPDATE public.community_posts SET resolved=false,accepted_id=NULL WHERE id=post;
  PERFORM pg_temp.is('unsolved takes it back', (SELECT count(*)::int FROM public.student_xp_awards WHERE source_id=post AND kind='doubt_solved' AND revoked_at IS NULL), 0);
  PERFORM count(*) FROM public.student_xp_leaderboard(pg_temp.k(1));
END $$;

-- Quiz
DO $$ DECLARE r uuid; got jsonb; level text; who uuid; pay int; BEGIN
  FOREACH level IN ARRAY ARRAY['easy','hard'] LOOP
    r := gen_random_uuid(); who := pg_temp.k(CASE level WHEN 'easy' THEN 5 ELSE 4 END); pay := CASE level WHEN 'easy' THEN 5 ELSE 15 END;
    INSERT INTO public.quiz_arena_requests(student_id,request_id,selection,free,lease_until,result,submitted_answers)
      VALUES (who,r,jsonb_build_object('difficulty',level),true,now(),
        '{"questions":[{"options":["a","b"],"correctIndex":1},{"options":["a","b"],"correctIndex":0}]}','{"0":1,"1":1}');
    got := public.score_quiz_arena(who,r,NULL,NULL);
    PERFORM pg_temp.is('quiz '||level, (got->>'xp')::int, pay);
    PERFORM pg_temp.is('quiz read again', (public.score_quiz_arena(who,r,NULL,NULL)->>'xp')::int, pay);
  END LOOP;
END $$;
ROLLBACK;
