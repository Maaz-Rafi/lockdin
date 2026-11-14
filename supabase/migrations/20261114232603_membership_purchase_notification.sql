ALTER TABLE public.app_inbox_events
  DROP CONSTRAINT app_inbox_events_kind_check,
  ADD CONSTRAINT app_inbox_events_kind_check CHECK (
    kind IN ('battle_join','battle_ready','battle_result','membership_purchase')
  );

CREATE FUNCTION lockdin_private.notify_membership_purchase()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  INSERT INTO public.app_inbox_events(student_id,kind,reference)
  VALUES (NEW.student_id,'membership_purchase',NEW.id)
  ON CONFLICT (student_id,kind,reference) DO NOTHING;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION lockdin_private.notify_membership_purchase() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION lockdin_private.notify_membership_purchase() TO service_role;

CREATE TRIGGER membership_purchase_inbox
AFTER UPDATE OF starts_at ON public.membership_purchases
FOR EACH ROW WHEN (
  OLD.starts_at IS NULL AND NEW.starts_at IS NOT NULL AND
  NEW.verified_at IS NOT NULL AND NEW.state IN ('captured','disputed')
)
EXECUTE FUNCTION lockdin_private.notify_membership_purchase();

CREATE OR REPLACE FUNCTION lockdin_private.inbox_items(p_student uuid)
RETURNS TABLE(key text, kind text, title text, description text, href text, created_at timestamptz, read_at timestamptz)
LANGUAGE sql STABLE SET search_path='' AS $$
 WITH items AS (
  SELECT 'a:'||a.id AS key,a.category AS kind,a.title,a.body AS description,a.destination AS href,a.sent_at AS created_at,NULL::timestamptz AS room_read
  FROM public.app_announcement_recipients ar JOIN public.app_announcements a ON a.id=ar.announcement_id
  WHERE ar.student_id=p_student AND a.status='sent' AND (a.expires_at IS NULL OR a.expires_at>now())
  UNION ALL
  SELECT 'c:'||m.id,'community',
    CASE WHEN bool_or(n.kind='mention') THEN 'Community mention' ELSE 'Community reply' END,
    CASE WHEN bool_or(n.kind='mention') THEN 'Someone mentioned you in Community.' ELSE 'Someone replied to your message.' END,
    '/community?space='||m.space_id||'&message='||m.id,max(n.created_at),s.read_at
  FROM public.hub_notifications n JOIN public.hub_messages m ON m.id=n.message_id
  LEFT JOIN public.hub_read_state s ON s.space_id=m.space_id AND s.student_id=p_student
  LEFT JOIN public.hub_preferences pref ON pref.student_id=p_student
  WHERE n.student_id=p_student AND m.deleted_at IS NULL AND NOT coalesce(s.muted,false) AND coalesce(pref.notifications,true)
    AND NOT EXISTS(SELECT 1 FROM public.hub_hidden h WHERE h.student_id=p_student AND h.hidden_id=m.author_id)
    AND lockdin_private.hub_can_read(p_student,m.space_id)
  GROUP BY m.id,m.space_id,s.read_at
  UNION ALL
  SELECT 'b:'||e.id,CASE WHEN e.kind='membership_purchase' THEN 'billing' ELSE 'battle' END,
    CASE e.kind WHEN 'battle_join' THEN 'Opponent joined' WHEN 'battle_ready' THEN 'Battle ready' WHEN 'membership_purchase' THEN 'Premium purchase confirmed' ELSE 'Battle result' END,
    CASE e.kind WHEN 'battle_join' THEN 'Your opponent is in the waiting room.' WHEN 'battle_ready' THEN 'Both players are ready.' WHEN 'membership_purchase' THEN 'Your payment was verified. View your plan and dates in My Subscription.' ELSE 'Your match results are available.' END,
    CASE WHEN e.kind='membership_purchase' THEN '/my-subscription'
         ELSE '/arena/'||e.reference||CASE WHEN e.kind='battle_result' THEN '/results' ELSE '' END END,e.created_at,NULL
  FROM public.app_inbox_events e WHERE e.student_id=p_student
 )
 SELECT i.key,i.kind,i.title,i.description,i.href,i.created_at,
    coalesce(r.read_at,CASE WHEN i.room_read>=i.created_at THEN i.room_read END)
 FROM items i LEFT JOIN public.app_inbox_receipts r ON r.student_id=p_student AND r.item=i.key
 WHERE r.dismissed_at IS NULL AND EXISTS(SELECT 1 FROM public.profiles WHERE id=p_student AND status='approved')
$$;
