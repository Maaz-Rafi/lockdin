-- Stage 5: Contextual Quick Chips + Admin-Gated Web Search Setting (OFF by default)

-- 1. Add web_search_enabled toggle (default false) to guide_settings
ALTER TABLE public.guide_settings
  ADD COLUMN IF NOT EXISTS web_search_enabled boolean NOT NULL DEFAULT false;

-- 2. Contextual quick suggestion chips managed by Admin and served by route context
CREATE TABLE IF NOT EXISTS public.lockie_contextual_chips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_prefix text NOT NULL DEFAULT '/',
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 90),
  prompt_template text NOT NULL CHECK (char_length(btrim(prompt_template)) BETWEEN 2 AND 300),
  sort_order integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lockie_contextual_chips_route_idx
  ON public.lockie_contextual_chips (enabled, route_prefix, sort_order);

ALTER TABLE public.lockie_contextual_chips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lockie_contextual_chips FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.lockie_contextual_chips TO authenticated;
GRANT ALL ON public.lockie_contextual_chips TO service_role;

DROP POLICY IF EXISTS lockie_contextual_chips_read ON public.lockie_contextual_chips;
CREATE POLICY lockie_contextual_chips_read
  ON public.lockie_contextual_chips FOR SELECT TO authenticated
  USING (enabled = true);

INSERT INTO public.lockie_contextual_chips (route_prefix, label, prompt_template, sort_order)
SELECT v.route_prefix, v.label, v.prompt_template, v.sort_order
FROM (VALUES
  ('/', 'Complete notes on my current chapter', 'Give me complete structured notes on my current chapter in this semester.', 1),
  ('/', 'What is my next exam & study priority?', 'What is my next upcoming exam and which topics should I prioritise first?', 2),
  ('/', 'Practice quiz on weak topics', 'Start a quick practice quiz on topics I still need to master.', 3),
  ('/subjects', 'Full chapter breakdown & formulas', 'Give complete structured revision notes with formulas and worked examples for this chapter.', 1),
  ('/vault', 'Summarise these notes for exams', 'Summarise my accessible notes for this subject into exam-ready revision points with citations.', 1),
  ('/arena', 'Host or join a Group Quiz Room', 'How do I host or join a Group Quiz Room with classmates?', 1),
  ('/rescue-kit', 'Last-night formula sheet & traps', 'Give me the high-weightage formulas and common exam traps for this subject.', 1)
) AS v(route_prefix, label, prompt_template, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.lockie_contextual_chips LIMIT 1);
