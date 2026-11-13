CREATE INDEX IF NOT EXISTS hub_resource_checksum_idx ON public.resource_versions(checksum) WHERE checksum IS NOT NULL;

CREATE TABLE public.hub_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  enabled boolean NOT NULL DEFAULT true,
  access text NOT NULL DEFAULT 'subscribers' CHECK(access IN ('students','subscribers')),
  room_creation text NOT NULL DEFAULT 'subscribers' CHECK(room_creation IN ('students','subscribers','disabled')),
  eligible_roles text[] NOT NULL DEFAULT ARRAY['student','moderator','admin'],
  posts_per_minute integer NOT NULL DEFAULT 20 CHECK(posts_per_minute BETWEEN 1 AND 60),
  file_kinds text[] NOT NULL DEFAULT ARRAY['image','pdf','voice'],
  image_mb integer NOT NULL DEFAULT 5 CHECK(image_mb BETWEEN 1 AND 5),
  pdf_mb integer NOT NULL DEFAULT 10 CHECK(pdf_mb BETWEEN 1 AND 10),
  voice_mb integer NOT NULL DEFAULT 4 CHECK(voice_mb BETWEEN 1 AND 4),
  voice_seconds integer NOT NULL DEFAULT 90 CHECK(voice_seconds BETWEEN 5 AND 90),
  retention_days integer NOT NULL DEFAULT 30 CHECK(retention_days BETWEEN 1 AND 90),
  CHECK(cardinality(eligible_roles)>0 AND eligible_roles <@ ARRAY['student','moderator','admin']),
  CHECK(file_kinds <@ ARRAY['image','pdf','voice'])
);
INSERT INTO public.hub_settings DEFAULT VALUES;

CREATE TABLE public.hub_spaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK(kind IN ('channel','room')),
  slug text UNIQUE,
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK(length(description)<=1200),
  category text NOT NULL DEFAULT 'Community' CHECK(length(category) BETWEEN 1 AND 60),
  subject_id uuid REFERENCES public.subjects ON DELETE SET NULL,
  chapter_id uuid REFERENCES public.units ON DELETE SET NULL,
  owner_id uuid REFERENCES public.profiles ON DELETE SET NULL,
  visibility text NOT NULL DEFAULT 'students' CHECK(visibility IN ('students','subscribers','private')),
  posting text NOT NULL DEFAULT 'members' CHECK(posting IN ('members','staff')),
  sort_order integer NOT NULL DEFAULT 0,
  capacity integer CHECK(capacity BETWEEN 2 AND 30),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK((kind='room') = (capacity IS NOT NULL)),
  CHECK(kind='room' OR visibility<>'private')
);
CREATE INDEX hub_spaces_listing_idx ON public.hub_spaces(kind,subject_id,sort_order) WHERE archived_at IS NULL;

CREATE TABLE public.hub_members (
  space_id uuid REFERENCES public.hub_spaces ON DELETE CASCADE,
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  goal text CHECK(length(goal)<=300),
  goal_completed boolean NOT NULL DEFAULT false,
  PRIMARY KEY(space_id,student_id)
);
CREATE INDEX hub_members_student_idx ON public.hub_members(student_id,space_id) WHERE removed_at IS NULL;

CREATE TABLE public.hub_invites (
  space_id uuid PRIMARY KEY REFERENCES public.hub_spaces ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE public.hub_moderators (student_id uuid PRIMARY KEY REFERENCES public.profiles ON DELETE CASCADE);
CREATE TABLE public.hub_restrictions (
  student_id uuid PRIMARY KEY REFERENCES public.profiles ON DELETE CASCADE,
  blocked boolean NOT NULL DEFAULT false,
  muted_until timestamptz,
  reason text NOT NULL DEFAULT '' CHECK(length(reason)<=500)
);
CREATE TABLE public.hub_preferences (
  student_id uuid PRIMARY KEY REFERENCES public.profiles ON DELETE CASCADE,
  handle text UNIQUE CHECK(handle ~ '^[a-z0-9_]{3,24}$'),
  presence text NOT NULL DEFAULT 'hidden' CHECK(presence IN ('hidden','online','away','dnd')),
  notifications boolean NOT NULL DEFAULT true
);
CREATE TABLE public.hub_hidden (
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  hidden_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  PRIMARY KEY(student_id,hidden_id),
  CHECK(student_id<>hidden_id)
);
CREATE TABLE public.hub_read_state (
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  space_id uuid REFERENCES public.hub_spaces ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT '-infinity',
  muted boolean NOT NULL DEFAULT false,
  PRIMARY KEY(student_id,space_id)
);
CREATE TABLE public.hub_presence (
  space_id uuid REFERENCES public.hub_spaces ON DELETE CASCADE,
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  typing_until timestamptz,
  PRIMARY KEY(space_id,student_id)
);

CREATE TABLE public.hub_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.hub_spaces ON DELETE CASCADE,
  author_id uuid REFERENCES public.profiles ON DELETE SET NULL,
  official boolean NOT NULL DEFAULT false,
  request_id uuid NOT NULL,
  parent_id uuid,
  body text NOT NULL DEFAULT '' CHECK(length(body)<=4000),
  vault_resource_id text REFERENCES public.resources ON DELETE SET NULL,
  poll_options text[] CHECK(cardinality(poll_options) BETWEEN 2 AND 6),
  pinned boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  edited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(space_id,id),
  UNIQUE(space_id,author_id,request_id),
  FOREIGN KEY(space_id,parent_id) REFERENCES public.hub_messages(space_id,id)
);
CREATE INDEX hub_messages_history_idx ON public.hub_messages(space_id,created_at DESC,id DESC);
CREATE INDEX hub_messages_thread_idx ON public.hub_messages(space_id,parent_id,created_at) WHERE parent_id IS NOT NULL;
ALTER TABLE public.hub_messages ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig,body)) STORED;
CREATE INDEX hub_messages_search_idx ON public.hub_messages USING gin(search_vector) WHERE deleted_at IS NULL;
CREATE TABLE public.hub_reactions (
  message_id uuid REFERENCES public.hub_messages ON DELETE CASCADE,
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  emoji text NOT NULL CHECK(length(emoji) BETWEEN 1 AND 12),
  PRIMARY KEY(message_id,student_id,emoji)
);
CREATE TABLE public.hub_votes (
  message_id uuid REFERENCES public.hub_messages ON DELETE CASCADE,
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  choice integer NOT NULL CHECK(choice BETWEEN 0 AND 5),
  PRIMARY KEY(message_id,student_id)
);
CREATE TABLE public.hub_notifications (
  student_id uuid REFERENCES public.profiles ON DELETE CASCADE,
  message_id uuid REFERENCES public.hub_messages ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('reply','mention')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(student_id,message_id,kind)
);
CREATE INDEX hub_notifications_student_idx ON public.hub_notifications(student_id,created_at DESC);

CREATE TABLE public.hub_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles ON DELETE CASCADE,
  space_id uuid NOT NULL REFERENCES public.hub_spaces ON DELETE CASCADE,
  message_id uuid,
  kind text NOT NULL CHECK(kind IN ('image','pdf','voice')),
  filename text NOT NULL CHECK(length(filename) BETWEEN 1 AND 200),
  mime text NOT NULL,
  bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 10485760),
  output_bytes integer NOT NULL DEFAULT 0 CHECK(output_bytes>=0),
  original_path text NOT NULL UNIQUE,
  source_purged_at timestamptz,
  state text NOT NULL DEFAULT 'uploading' CHECK(state IN ('uploading','queued','processing','ready','failed','removed','purged')),
  page_count integer NOT NULL DEFAULT 0 CHECK(page_count BETWEEN 0 AND 40),
  lease uuid,
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(space_id,message_id) REFERENCES public.hub_messages(space_id,id)
);
CREATE INDEX hub_media_queue_idx ON public.hub_media(state,created_at);
CREATE INDEX hub_media_message_idx ON public.hub_media(message_id);
CREATE INDEX hub_media_expiry_idx ON public.hub_media(expires_at) WHERE state<>'purged';

CREATE TABLE public.hub_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES public.profiles ON DELETE SET NULL,
  space_id uuid NOT NULL REFERENCES public.hub_spaces ON DELETE CASCADE,
  message_id uuid,
  media_id uuid REFERENCES public.hub_media ON DELETE SET NULL,
  reason text NOT NULL CHECK(reason IN ('harassment','unwanted-contact','spam','inappropriate','copyright','other')),
  details text NOT NULL DEFAULT '' CHECK(length(details)<=1000),
  snapshot jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','dismissed','actioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(space_id,message_id) REFERENCES public.hub_messages(space_id,id)
);
CREATE INDEX hub_reports_queue_idx ON public.hub_reports(status,created_at DESC);
CREATE TABLE public.hub_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL,
  action text NOT NULL,
  target text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.hub_spaces(kind,slug,name,category,subject_id,posting,sort_order)
SELECT 'channel',seed.slug,seed.name,seed.category,(SELECT id FROM public.subjects WHERE code=seed.code),
  CASE WHEN seed.slug='announcements' THEN 'staff' ELSE 'members' END,seed.position
FROM (VALUES
 ('general','General','Community',NULL,1),('announcements','Announcements','Community',NULL,2),
 ('accounting','Accounting','Subjects','BBA101',3),
 ('business-mathematics','Business Mathematics','Subjects','BBA102',4),
 ('anthropology','Cultural Anthropology','Subjects','BBA103',5),
 ('doubt-solving','Doubt solving','Study',NULL,6),('resources','Resources','Study',NULL,7),
 ('study-lounge','Study lounge','Study',NULL,8),('memes-and-chill','Memes and chill','Community',NULL,9)
) seed(slug,name,category,code,position);

INSERT INTO storage.buckets(id,name,public,file_size_limit)
VALUES ('hub-quarantine','hub-quarantine',false,10485760),('hub-previews','hub-previews',false,10485760);
CREATE POLICY hub_storage_private ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
  USING(bucket_id NOT IN ('hub-quarantine','hub-previews')) WITH CHECK(bucket_id NOT IN ('hub-quarantine','hub-previews'));

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['hub_settings','hub_spaces','hub_members','hub_invites','hub_moderators','hub_restrictions',
    'hub_preferences','hub_hidden','hub_read_state','hub_presence','hub_messages','hub_reactions','hub_votes',
    'hub_notifications','hub_media','hub_reports','hub_audit'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM public,anon,authenticated',t);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO service_role',t);
  END LOOP;
END $$;
GRANT USAGE,SELECT ON SEQUENCE public.hub_audit_id_seq TO service_role;

CREATE FUNCTION lockdin_private.hub_eligible(p_student uuid,p_access text DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
   SELECT 1 FROM public.profiles p CROSS JOIN public.hub_settings s
   LEFT JOIN public.hub_restrictions r ON r.student_id=p.id
   WHERE p.id=p_student AND p.status='approved' AND (p.role=ANY(s.eligible_roles)
     OR ('moderator'=ANY(s.eligible_roles) AND EXISTS(SELECT 1 FROM public.hub_moderators hm WHERE hm.student_id=p.id)))
   AND s.enabled AND NOT coalesce(r.blocked,false)
   AND EXISTS(SELECT 1 FROM auth.users u JOIN auth.identities i ON i.user_id=u.id
     WHERE u.id=p.id AND u.email_confirmed_at IS NOT NULL AND i.provider='google'
       AND i.identity_data->'email_verified'='true'::jsonb AND lower(i.identity_data->>'email')=lower(u.email))
   AND ((s.access='students' AND coalesce(p_access,'students')='students') OR EXISTS(
     SELECT 1 FROM public.subscription_entitlements e WHERE e.student_id=p.id AND e.revoked_at IS NULL
       AND e.starts_at<=now() AND e.expires_at>now()))
 )
$$;

CREATE FUNCTION lockdin_private.hub_can_read(p_student uuid,p_space uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.hub_spaces s WHERE s.id=p_space AND s.archived_at IS NULL
    AND lockdin_private.hub_eligible(p_student,CASE WHEN s.visibility='subscribers' THEN 'subscribers' ELSE 'students' END)
    AND (s.kind='channel' OR EXISTS(SELECT 1 FROM public.hub_members m WHERE m.space_id=s.id
      AND m.student_id=p_student AND m.removed_at IS NULL)))
$$;

CREATE FUNCTION public.hub_access(p_student uuid,p_space uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT CASE WHEN p_space IS NULL THEN lockdin_private.hub_eligible(p_student)
    ELSE lockdin_private.hub_can_read(p_student,p_space) END
$$;

CREATE FUNCTION lockdin_private.hub_receive(p_topic text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.hub_spaces s WHERE 'hub:'||s.topic::text=p_topic
    AND lockdin_private.hub_can_read(auth.uid(),s.id))
$$;
REVOKE ALL ON FUNCTION lockdin_private.hub_eligible(uuid,text),lockdin_private.hub_can_read(uuid,uuid),
  lockdin_private.hub_receive(text),public.hub_access(uuid,uuid) FROM public,anon,authenticated;
GRANT USAGE ON SCHEMA lockdin_private TO service_role;
GRANT EXECUTE ON FUNCTION lockdin_private.hub_eligible(uuid,text),lockdin_private.hub_can_read(uuid,uuid),
  public.hub_access(uuid,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION lockdin_private.hub_receive(text) TO authenticated;
DO $$ BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE 'CREATE POLICY hub_receive ON realtime.messages FOR SELECT TO authenticated USING (extension=''broadcast'' AND lockdin_private.hub_receive(realtime.topic()))';
    EXECUTE 'CREATE POLICY hub_receive_guard ON realtime.messages AS RESTRICTIVE FOR SELECT TO authenticated
      USING (coalesce(realtime.topic(),'''') NOT LIKE ''hub:%'' OR (extension=''broadcast'' AND lockdin_private.hub_receive(realtime.topic())))';
    EXECUTE 'CREATE POLICY hub_anon_guard ON realtime.messages AS RESTRICTIVE FOR SELECT TO anon
      USING (coalesce(realtime.topic(),'''') NOT LIKE ''hub:%'')';
    EXECUTE 'CREATE POLICY hub_publish_guard ON realtime.messages AS RESTRICTIVE FOR INSERT TO anon,authenticated
      WITH CHECK (coalesce(realtime.topic(),'''') NOT LIKE ''hub:%'')';
  END IF;
END $$;

CREATE FUNCTION lockdin_private.hub_signal(p_space uuid) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE channel uuid;
BEGIN
  SELECT topic INTO channel FROM public.hub_spaces WHERE id=p_space;
  IF channel IS NOT NULL AND to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL THEN
    EXECUTE 'SELECT realtime.send($1,$2,$3,$4)' USING '{}'::jsonb,'changed','hub:'||channel::text,true;
  END IF;
END $$;

CREATE FUNCTION lockdin_private.hub_signal_row() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item jsonb := CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME='hub_spaces' THEN
    target := (item->>'id')::uuid;
    IF TG_OP='UPDATE' AND OLD.topic IS DISTINCT FROM NEW.topic
      AND to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL THEN
      EXECUTE 'SELECT realtime.send($1,$2,$3,$4)' USING '{}'::jsonb,'changed','hub:'||OLD.topic::text,true;
    END IF;
  ELSE
    target := (item->>'space_id')::uuid;
    IF target IS NULL THEN SELECT space_id INTO target FROM public.hub_messages WHERE id=(item->>'message_id')::uuid; END IF;
  END IF;
  PERFORM lockdin_private.hub_signal(target);
  RETURN NULL;
END $$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['hub_spaces','hub_messages','hub_members','hub_reactions','hub_votes','hub_media','hub_presence'] LOOP
    EXECUTE format('CREATE TRIGGER signal_hub_change AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION lockdin_private.hub_signal_row()',t);
  END LOOP;
END $$;

CREATE FUNCTION public.hub_join(p_student uuid,p_space uuid,p_token_hash text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE room public.hub_spaces;
BEGIN
  SELECT * INTO room FROM public.hub_spaces WHERE id=p_space AND kind='room' AND archived_at IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT lockdin_private.hub_eligible(p_student,CASE WHEN room.visibility='subscribers' THEN 'subscribers' ELSE 'students' END)
    THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Room not available.'; END IF;
  IF EXISTS(SELECT 1 FROM public.hub_members WHERE space_id=p_space AND student_id=p_student AND removed_at IS NULL) THEN RETURN room.id; END IF;
  IF EXISTS(SELECT 1 FROM public.hub_members WHERE space_id=p_space AND student_id=p_student AND removed_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Room membership was removed.'; END IF;
  IF room.visibility='private' AND NOT EXISTS(SELECT 1 FROM public.hub_invites WHERE space_id=p_space
    AND token_hash=p_token_hash AND expires_at>now()) THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Invitation is invalid or expired.'; END IF;
  IF (SELECT count(*) FROM public.hub_members WHERE space_id=p_space AND removed_at IS NULL)>=room.capacity THEN
    RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='This room is full.'; END IF;
  INSERT INTO public.hub_members(space_id,student_id) VALUES(p_space,p_student);
  RETURN room.id;
END $$;

CREATE FUNCTION public.hub_room_create(p_student uuid,p_room jsonb) RETURNS uuid
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE target uuid;
DECLARE policy text;
DECLARE subject uuid := (p_room->>'subject_id')::uuid;
DECLARE chapter uuid := (p_room->>'chapter_id')::uuid;
BEGIN
  SELECT room_creation INTO policy FROM public.hub_settings WHERE id;
  IF policy='disabled' OR NOT lockdin_private.hub_eligible(p_student,policy) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Room creation is unavailable.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.subjects WHERE id=subject AND status='published')
    OR (chapter IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.units WHERE id=chapter AND subject_id=subject AND status='published'))
    THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Choose a published subject and matching chapter.'; END IF;
  INSERT INTO public.hub_spaces(kind,name,description,subject_id,chapter_id,owner_id,visibility,capacity)
    VALUES('room',p_room->>'name',p_room->>'description',subject,chapter,p_student,p_room->>'visibility',(p_room->>'capacity')::integer)
    RETURNING id INTO target;
  INSERT INTO public.hub_members(space_id,student_id) VALUES(target,p_student);
  RETURN target;
END $$;

CREATE FUNCTION public.hub_room_change(p_student uuid,p_space uuid,p_action text,p_values jsonb) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE room public.hub_spaces;
DECLARE member uuid := (p_values->>'student_id')::uuid;
BEGIN
  SELECT * INTO room FROM public.hub_spaces WHERE id=p_space AND kind='room' FOR UPDATE;
  IF NOT FOUND OR NOT lockdin_private.hub_can_read(p_student,p_space) THEN
    RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Room not available.'; END IF;
  IF p_action='leave' AND room.owner_id IS DISTINCT FROM p_student THEN
    DELETE FROM public.hub_members WHERE space_id=p_space AND student_id=p_student;
    DELETE FROM public.hub_presence WHERE space_id=p_space AND student_id=p_student;
    UPDATE public.hub_spaces SET topic=gen_random_uuid() WHERE id=p_space;
    RETURN;
  END IF;
  IF p_action='goal' THEN
    UPDATE public.hub_members SET goal=nullif(p_values->>'goal',''),goal_completed=coalesce((p_values->>'completed')::boolean,false)
      WHERE space_id=p_space AND student_id=p_student AND removed_at IS NULL;
    RETURN;
  END IF;
  IF room.owner_id IS DISTINCT FROM p_student THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Only the room owner can do that.'; END IF;
  CASE p_action
    WHEN 'edit' THEN
      IF (SELECT count(*) FROM public.hub_members WHERE space_id=p_space AND removed_at IS NULL)>(p_values->>'capacity')::integer THEN
        RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Capacity cannot be lower than the current membership.'; END IF;
      UPDATE public.hub_spaces SET name=p_values->>'name',description=p_values->>'description',
        capacity=(p_values->>'capacity')::integer,visibility=p_values->>'visibility',
        topic=CASE WHEN visibility IS DISTINCT FROM p_values->>'visibility' THEN gen_random_uuid() ELSE topic END WHERE id=p_space;
      IF room.visibility IS DISTINCT FROM p_values->>'visibility' THEN DELETE FROM public.hub_invites WHERE space_id=p_space; END IF;
    WHEN 'remove' THEN
      IF member=p_student THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Transfer ownership or archive the room.'; END IF;
      UPDATE public.hub_members SET removed_at=now() WHERE space_id=p_space AND student_id=member AND removed_at IS NULL;
      DELETE FROM public.hub_presence WHERE space_id=p_space AND student_id=member;
      UPDATE public.hub_spaces SET topic=gen_random_uuid() WHERE id=p_space;
    WHEN 'transfer' THEN
      IF NOT EXISTS(SELECT 1 FROM public.hub_members WHERE space_id=p_space AND student_id=member AND removed_at IS NULL)
        THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Choose a current room member.'; END IF;
      UPDATE public.hub_spaces SET owner_id=member WHERE id=p_space;
      DELETE FROM public.hub_invites WHERE space_id=p_space;
    WHEN 'archive' THEN
      UPDATE public.hub_spaces SET archived_at=now(),topic=gen_random_uuid() WHERE id=p_space;
      DELETE FROM public.hub_invites WHERE space_id=p_space;
    WHEN 'invite' THEN
      IF room.visibility<>'private' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Only private rooms need an invitation.'; END IF;
      INSERT INTO public.hub_invites(space_id,token_hash,expires_at) VALUES(p_space,p_values->>'hash',now()+interval '24 hours')
        ON CONFLICT(space_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at;
    ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Transfer ownership or archive the room before leaving.';
  END CASE;
END $$;

CREATE FUNCTION public.hub_send(p_student uuid,p_space uuid,p_request uuid,p_body text,p_parent uuid,p_poll text[],
  p_resource text,p_media uuid[]) RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE room public.hub_spaces;
DECLARE target uuid;
DECLARE parent_author uuid;
BEGIN
  SELECT * INTO room FROM public.hub_spaces WHERE id=p_space FOR SHARE;
  IF NOT FOUND OR NOT lockdin_private.hub_can_read(p_student,p_space) THEN
    RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Discussion not available.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_student::text||p_request::text,73211));
  SELECT id INTO target FROM public.hub_messages WHERE space_id=p_space AND author_id=p_student AND request_id=p_request;
  IF FOUND THEN RETURN target; END IF;
  IF room.posting='staff' OR EXISTS(SELECT 1 FROM public.hub_restrictions WHERE student_id=p_student AND muted_until>now()) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Posting is disabled for this discussion.'; END IF;
  IF p_parent IS NOT NULL THEN
    SELECT author_id INTO parent_author FROM public.hub_messages WHERE id=p_parent AND space_id=p_space AND deleted_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Reply target not found.'; END IF;
  END IF;
  IF cardinality(p_media)>0 THEN
    PERFORM 1 FROM public.hub_media WHERE id=ANY(p_media) ORDER BY id FOR UPDATE;
    IF (SELECT count(*) FROM public.hub_media WHERE id=ANY(p_media) AND student_id=p_student AND space_id=p_space
        AND state='ready' AND expires_at>now() AND message_id IS NULL)<>cardinality(p_media) THEN
      RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Wait for your attachments to finish processing.'; END IF;
  END IF;
  INSERT INTO public.hub_messages(space_id,author_id,request_id,body,parent_id,poll_options,vault_resource_id)
  VALUES(p_space,p_student,p_request,p_body,p_parent,p_poll,p_resource)
  ON CONFLICT(space_id,author_id,request_id) DO NOTHING RETURNING id INTO target;
  IF target IS NULL THEN
    SELECT id INTO target FROM public.hub_messages WHERE space_id=p_space AND author_id=p_student AND request_id=p_request;
    RETURN target;
  END IF;
  UPDATE public.hub_media SET message_id=target WHERE id=ANY(p_media);
  INSERT INTO public.hub_notifications(student_id,message_id,kind)
  SELECT recipient,target,notice FROM (
    SELECT parent_author AS recipient,'reply' AS notice WHERE parent_author IS NOT NULL
    UNION
    SELECT p.student_id,'mention' FROM public.hub_preferences p
    JOIN regexp_matches(p_body,'(^|[^[:alnum:]_])@([a-z0-9_]{3,24})(?=$|[^[:alnum:]_])','gi') AS mention
      ON p.handle=lower(mention[2])
  ) recipients
  WHERE recipient<>p_student AND lockdin_private.hub_can_read(recipient,p_space)
    AND NOT EXISTS(SELECT 1 FROM public.hub_hidden WHERE student_id=recipient AND hidden_id=p_student)
  ON CONFLICT DO NOTHING;
  RETURN target;
END $$;

CREATE FUNCTION public.hub_media_claim(p_voice boolean DEFAULT false) RETURNS SETOF public.hub_media
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  UPDATE public.hub_media SET state='failed' WHERE state='processing' AND lease_until<now() AND attempts>=3;
  RETURN QUERY WITH picked AS (
    SELECT id FROM public.hub_media WHERE expires_at>now() AND (p_voice OR kind<>'voice') AND (state='queued' OR (state='processing' AND lease_until<now()))
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1
  )
  UPDATE public.hub_media m SET state='processing',lease=gen_random_uuid(),lease_until=now()+interval '15 minutes',attempts=attempts+1
    FROM picked WHERE m.id=picked.id RETURNING m.*;
END $$;

REVOKE ALL ON FUNCTION lockdin_private.hub_signal(uuid),lockdin_private.hub_signal_row(),public.hub_join(uuid,uuid,text),
  public.hub_room_create(uuid,jsonb),public.hub_room_change(uuid,uuid,text,jsonb),public.hub_send(uuid,uuid,uuid,text,uuid,text[],text,uuid[]),
  public.hub_media_claim(boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.hub_signal(uuid),public.hub_join(uuid,uuid,text),public.hub_room_create(uuid,jsonb),
  public.hub_room_change(uuid,uuid,text,jsonb),public.hub_send(uuid,uuid,uuid,text,uuid,text[],text,uuid[]),public.hub_media_claim(boolean) TO service_role;

CREATE FUNCTION public.hub_overview(p_student uuid)
RETURNS TABLE(id uuid,kind text,slug text,name text,description text,category text,subject_id uuid,chapter_id uuid,
 visibility text,posting text,capacity integer,owner_id uuid,own boolean,joined boolean,members bigint,unread bigint,muted boolean)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT s.id,s.kind,s.slug,s.name,s.description,s.category,s.subject_id,s.chapter_id,s.visibility,s.posting,s.capacity,s.owner_id,
    coalesce(s.owner_id=p_student,false), (s.kind='channel' OR m.student_id IS NOT NULL),
    CASE WHEN s.kind='room' THEN (SELECT count(*) FROM public.hub_members hm WHERE hm.space_id=s.id AND hm.removed_at IS NULL) ELSE 0 END,
    CASE WHEN s.kind='channel' OR m.student_id IS NOT NULL THEN (
      SELECT count(*) FROM (SELECT 1 FROM public.hub_messages msg WHERE msg.space_id=s.id
      AND msg.created_at>coalesce(rs.read_at,'-infinity') AND msg.author_id IS DISTINCT FROM p_student AND msg.deleted_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM public.hub_hidden h WHERE h.student_id=p_student AND h.hidden_id=msg.author_id) LIMIT 100) bounded
    ) ELSE 0 END,coalesce(rs.muted,false)
  FROM public.hub_spaces s LEFT JOIN public.hub_members m ON m.space_id=s.id AND m.student_id=p_student AND m.removed_at IS NULL
  LEFT JOIN public.hub_read_state rs ON rs.space_id=s.id AND rs.student_id=p_student
  WHERE s.archived_at IS NULL AND (s.visibility<>'private' OR m.student_id IS NOT NULL)
    AND lockdin_private.hub_eligible(p_student,CASE WHEN s.visibility='subscribers' THEN 'subscribers' ELSE 'students' END)
  ORDER BY s.kind,s.sort_order,s.name,s.id LIMIT 250
$$;
CREATE FUNCTION public.hub_student_notifications(p_student uuid)
RETURNS TABLE(message_id uuid,space_id uuid,kind text,created_at timestamptz)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT n.message_id,m.space_id,n.kind,n.created_at FROM public.hub_notifications n
  JOIN public.hub_messages m ON m.id=n.message_id
  LEFT JOIN public.hub_read_state rs ON rs.space_id=m.space_id AND rs.student_id=p_student
  WHERE n.student_id=p_student AND NOT coalesce(rs.muted,false) AND m.deleted_at IS NULL
    AND m.created_at>coalesce(rs.read_at,'-infinity')
    AND NOT EXISTS(SELECT 1 FROM public.hub_hidden h WHERE h.student_id=p_student AND h.hidden_id=m.author_id)
    AND lockdin_private.hub_can_read(p_student,m.space_id)
  ORDER BY n.created_at DESC LIMIT 30
$$;
CREATE FUNCTION public.hub_reaction_counts(p_ids uuid[],p_student uuid)
RETURNS TABLE(message_id uuid,emoji text,count bigint,mine boolean)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT r.message_id,r.emoji,count(*),bool_or(r.student_id=p_student)
  FROM public.hub_reactions r WHERE r.message_id=ANY(p_ids) GROUP BY r.message_id,r.emoji
$$;
CREATE FUNCTION public.hub_vote_counts(p_ids uuid[],p_student uuid)
RETURNS TABLE(message_id uuid,choice integer,count bigint,mine boolean)
LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT v.message_id,v.choice,count(*),bool_or(v.student_id=p_student)
  FROM public.hub_votes v WHERE v.message_id=ANY(p_ids) GROUP BY v.message_id,v.choice
$$;
CREATE FUNCTION public.hub_media_reserve(p_student uuid,p_space uuid,p_values jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $$
DECLARE config public.hub_settings;
DECLARE target uuid := gen_random_uuid();
DECLARE media_kind text := p_values->>'kind';
DECLARE media_bytes integer := (p_values->>'bytes')::integer;
DECLARE allowed_mb integer;
BEGIN
  PERFORM pg_advisory_xact_lock(782610);
  SELECT * INTO config FROM public.hub_settings WHERE id;
  IF NOT lockdin_private.hub_can_read(p_student,p_space)
    OR EXISTS(SELECT 1 FROM public.hub_spaces WHERE id=p_space AND posting='staff')
    OR EXISTS(SELECT 1 FROM public.hub_restrictions WHERE student_id=p_student AND muted_until>now())
    THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Attachments are unavailable here.'; END IF;
  allowed_mb := CASE media_kind WHEN 'image' THEN config.image_mb WHEN 'pdf' THEN config.pdf_mb ELSE config.voice_mb END;
  IF NOT (media_kind=ANY(config.file_kinds)) OR media_bytes>allowed_mb*1048576 THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='This file type or size is not allowed.'; END IF;
  IF (SELECT coalesce(sum((CASE WHEN source_purged_at IS NULL THEN 10485760 ELSE 0 END)+output_bytes),0)
      FROM public.hub_media WHERE state<>'purged')+10485760>250*1048576
    OR (SELECT coalesce(sum((CASE WHEN source_purged_at IS NULL THEN 10485760 ELSE 0 END)+output_bytes),0)
      FROM public.hub_media WHERE state<>'purged' AND student_id=p_student)+10485760>50*1048576 THEN
    RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Community storage allowance reached.'; END IF;
  INSERT INTO public.hub_media(id,student_id,space_id,kind,filename,mime,bytes,original_path,expires_at)
    VALUES(target,p_student,p_space,media_kind,p_values->>'filename',p_values->>'mime',media_bytes,
      p_student::text||'/'||target::text,now()+make_interval(days=>config.retention_days));
  RETURN target;
END $$;

CREATE FUNCTION lockdin_private.hub_rotate_topics() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  UPDATE public.hub_spaces SET topic=gen_random_uuid() WHERE archived_at IS NULL;
  RETURN NULL;
END $$;
CREATE TRIGGER hub_settings_access_changed AFTER UPDATE OF enabled,access,eligible_roles ON public.hub_settings
  FOR EACH STATEMENT EXECUTE FUNCTION lockdin_private.hub_rotate_topics();
CREATE TRIGGER hub_restriction_changed AFTER INSERT OR UPDATE OR DELETE ON public.hub_restrictions
  FOR EACH STATEMENT EXECUTE FUNCTION lockdin_private.hub_rotate_topics();
CREATE TRIGGER hub_moderators_changed AFTER INSERT OR UPDATE OR DELETE ON public.hub_moderators
  FOR EACH STATEMENT EXECUTE FUNCTION lockdin_private.hub_rotate_topics();
CREATE TRIGGER hub_entitlements_changed AFTER INSERT OR UPDATE OF expires_at,revoked_at,starts_at OR DELETE ON public.subscription_entitlements
  FOR EACH STATEMENT EXECUTE FUNCTION lockdin_private.hub_rotate_topics();
CREATE TRIGGER hub_profiles_access_changed AFTER UPDATE OF role,status ON public.profiles
  FOR EACH STATEMENT EXECUTE FUNCTION lockdin_private.hub_rotate_topics();

REVOKE ALL ON FUNCTION lockdin_private.hub_rotate_topics(),public.hub_overview(uuid),public.hub_student_notifications(uuid),
  public.hub_reaction_counts(uuid[],uuid),public.hub_vote_counts(uuid[],uuid),public.hub_media_reserve(uuid,uuid,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hub_overview(uuid),public.hub_student_notifications(uuid),
  public.hub_reaction_counts(uuid[],uuid),public.hub_vote_counts(uuid[],uuid),public.hub_media_reserve(uuid,uuid,jsonb) TO service_role;

CREATE FUNCTION public.hub_media_publish(p_id uuid,p_lease uuid,p_pages integer,p_bytes integer)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item public.hub_media;
DECLARE config public.hub_settings;
BEGIN
  PERFORM pg_advisory_xact_lock(782610);
  SELECT * INTO item FROM public.hub_media WHERE id=p_id AND lease=p_lease AND state='processing'
    AND lease_until>now() AND expires_at>now() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO config FROM public.hub_settings WHERE id;
  IF NOT lockdin_private.hub_can_read(item.student_id,item.space_id) OR NOT (item.kind=ANY(config.file_kinds))
    OR (SELECT coalesce(sum((CASE WHEN source_purged_at IS NULL THEN 10485760 ELSE 0 END)+output_bytes),0) FROM public.hub_media WHERE state<>'purged')+p_bytes>250*1048576
    OR (SELECT coalesce(sum((CASE WHEN source_purged_at IS NULL THEN 10485760 ELSE 0 END)+output_bytes),0) FROM public.hub_media WHERE state<>'purged' AND student_id=item.student_id)+p_bytes>50*1048576
    THEN RETURN false; END IF;
  UPDATE public.hub_media SET state='ready',page_count=p_pages,output_bytes=p_bytes WHERE id=p_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.hub_media_publish(uuid,uuid,integer,integer) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hub_media_publish(uuid,uuid,integer,integer) TO service_role;

CREATE FUNCTION public.hub_admin_usage() RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object('channels',(SELECT count(*) FROM public.hub_spaces WHERE kind='channel' AND archived_at IS NULL),
 'rooms',(SELECT count(*) FROM public.hub_spaces WHERE kind='room' AND archived_at IS NULL),
 'messages',(SELECT count(*) FROM public.hub_messages WHERE deleted_at IS NULL),
 'bytes',(SELECT coalesce(sum((CASE WHEN source_purged_at IS NULL THEN bytes ELSE 0 END)+output_bytes),0) FROM public.hub_media WHERE state<>'purged'),
 'pending',(SELECT count(*) FROM public.hub_media WHERE state IN ('queued','processing')),
 'failed',(SELECT count(*) FROM public.hub_media WHERE state='failed'),
 'open_reports',(SELECT count(*) FROM public.hub_reports WHERE status='open'))
$$;
CREATE FUNCTION public.hub_manage_space(p_space uuid,p_action text,p_values jsonb,p_actor text)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE target public.hub_spaces;
BEGIN
 SELECT * INTO target FROM public.hub_spaces WHERE id=p_space FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Discussion not found.'; END IF;
 CASE p_action
  WHEN 'archive' THEN
    UPDATE public.hub_spaces SET archived_at=now(),topic=gen_random_uuid() WHERE id=p_space;
    DELETE FROM public.hub_invites WHERE space_id=p_space;
  WHEN 'deleteChannel' THEN
    IF target.kind<>'channel' OR EXISTS(SELECT 1 FROM public.hub_messages WHERE space_id=p_space)
      OR EXISTS(SELECT 1 FROM public.hub_media WHERE space_id=p_space AND state<>'purged')
      OR EXISTS(SELECT 1 FROM public.hub_reports WHERE space_id=p_space)
      THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Archive a channel with history or pending media.'; END IF;
    DELETE FROM public.hub_spaces WHERE id=p_space;
  WHEN 'room' THEN
    IF target.kind<>'room' OR (SELECT count(*) FROM public.hub_members WHERE space_id=p_space AND removed_at IS NULL)>(p_values->>'capacity')::integer
      THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Choose a room and a capacity at least as large as its membership.'; END IF;
    UPDATE public.hub_spaces SET visibility=p_values->>'visibility',capacity=(p_values->>'capacity')::integer,
      topic=gen_random_uuid() WHERE id=p_space;
    IF target.visibility IS DISTINCT FROM p_values->>'visibility' THEN DELETE FROM public.hub_invites WHERE space_id=p_space; END IF;
  ELSE RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Unknown management action.';
 END CASE;
 INSERT INTO public.hub_audit(actor,action,target) VALUES(p_actor,p_action,p_space::text);
END $$;
REVOKE ALL ON FUNCTION public.hub_admin_usage(),public.hub_manage_space(uuid,text,jsonb,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hub_admin_usage(),public.hub_manage_space(uuid,text,jsonb,text) TO service_role;
