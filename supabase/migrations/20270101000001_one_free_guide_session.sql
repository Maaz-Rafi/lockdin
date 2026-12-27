-- Students without LOCKD+ get one Guide Home session, on one chapter they pick once.
-- LOCKD+ and the free launch keep unlimited sessions. Admin can change the number in Guide > Feature gates.
-- Sessions taken before today do not count: everyone gets their one free session.
INSERT INTO public.feature_gates
  (feature_key, tier, daily_limit, free_trial_credits, monthly_free_limit, enabled, title, description)
VALUES
  ('guide_session', 'premium', NULL, 1, 0, true, 'Lockie Study Sessions',
   'Free students get one session on one chapter. LOCKD+ has no limit.')
ON CONFLICT (feature_key) DO UPDATE SET
  tier = 'premium', daily_limit = NULL, free_trial_credits = 1, monthly_free_limit = 0,
  description = EXCLUDED.description, updated_at = now();
