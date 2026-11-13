UPDATE public.subjects AS subject
SET name = corrected.name
FROM (VALUES
  ('BBA101', 'Financial Accounting'),
  ('BBA102', 'Business Mathematics'),
  ('BBA103', 'Cultural Anthropology'),
  ('BBA104', 'Language, Literature & Rhetoric'),
  ('BBA105', 'Technology & Literacy for Managers')
) AS corrected(code, name)
WHERE subject.code = corrected.code AND subject.name IS DISTINCT FROM corrected.name;

DO $$
BEGIN
  IF to_regclass('public.hub_spaces') IS NOT NULL THEN
    UPDATE public.hub_spaces AS channel
    SET name = subject.name
    FROM public.subjects AS subject
    WHERE channel.subject_id = subject.id AND channel.kind = 'channel'
      AND (channel.slug, subject.code) IN (
        ('accounting', 'BBA101'),
        ('business-mathematics', 'BBA102'),
        ('anthropology', 'BBA103')
      )
      AND channel.name IS DISTINCT FROM subject.name;
  END IF;
END $$;
