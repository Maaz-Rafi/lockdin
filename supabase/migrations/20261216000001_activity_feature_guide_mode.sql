-- Add 'guide_mode' to public.activity_feature enum in its own transaction
-- so subsequent migrations and functions never hit unsafe new-enum-value errors.
ALTER TYPE public.activity_feature ADD VALUE IF NOT EXISTS 'guide_mode';
