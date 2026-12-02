-- Pre-launch refinements:
-- 1. Guarantee Public Leaderboard Participation defaults ON for all new student profiles.
-- 2. Replace 'brief_ai' & 'handwritten' resource categories with 'premium_lockdin' (PDF/PPT/PPTX/JPEG/PNG).
-- 3. Remove per-student micro AI caps (dailyInr=45, premiumInr=45, trialInr=45, grantMonthlyInr=45,
--    dailyAttempts=1000, premiumOrdinary=10000, trialOrdinary=10000) while keeping 45 INR collective monthly cap.

ALTER TABLE public.profiles
  ALTER COLUMN is_public SET DEFAULT true;

CREATE OR REPLACE FUNCTION lockdin_private.create_student_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, nickname, avatar_url, is_public)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NULL,
    NEW.raw_user_meta_data->>'avatar_url',
    true
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

ALTER TABLE public.resources
  DROP CONSTRAINT IF EXISTS resources_category_check,
  DROP CONSTRAINT IF EXISTS resources_access_check,
  ADD CONSTRAINT resources_category_check CHECK (
    category IN ('teacher', 'student', 'premium', 'professor', 'premium_lockdin', 'short_written')
  ),
  ADD CONSTRAINT resources_access_check CHECK (
    (category = 'professor' AND NOT requires_subscription AND file_kind IN ('pdf', 'ppt', 'pptx'))
    OR (category = 'short_written' AND requires_subscription AND file_kind IN ('pdf', 'ppt', 'pptx'))
    OR (category = 'premium_lockdin' AND requires_subscription AND file_kind IN ('pdf', 'ppt', 'pptx', 'jpeg', 'png'))
    OR (category IN ('teacher', 'student', 'premium') AND (requires_subscription OR (category = 'teacher' AND file_kind = 'pptx')))
  );

UPDATE public.ai_gateway_config
SET settings = jsonb_set(
  settings,
  '{paidControls}',
  COALESCE(settings->'paidControls', '{}'::jsonb) || jsonb_build_object(
    'dailyAttempts', 1000,
    'dailyInr', 45,
    'monthlyInr', 45,
    'premiumInr', 45,
    'trialInr', 45,
    'grantMonthlyInr', 45,
    'trialGlobalInr', 45,
    'premiumOrdinary', 10000,
    'trialOrdinary', 10000,
    'premiumGrades', 1000,
    'trialGrades', 1000
  )
)
WHERE singleton AND settings ? 'paidControls';
