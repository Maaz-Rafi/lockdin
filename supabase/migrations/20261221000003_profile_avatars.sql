-- Stage 4: Unified Profile Avatars (16 Presets + Verified Custom Image Uploads)

-- 1. Extend profiles with normalized avatar fields
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_key text,
  ADD COLUMN IF NOT EXISTS avatar_storage_path text,
  ADD COLUMN IF NOT EXISTS avatar_status text NOT NULL DEFAULT 'preset';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_avatar_key_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_avatar_key_check
      CHECK (avatar_key IS NULL OR avatar_key ~ '^lockdin-avatar-(0[1-9]|1[0-6])$');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_avatar_status_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_avatar_status_check
      CHECK (avatar_status IN ('preset', 'approved', 'removed'));
  END IF;
END $$;

-- 2. Deterministic default preset key helper + backfill + insert trigger
CREATE OR REPLACE FUNCTION public.assign_default_profile_avatar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_idx integer;
BEGIN
  IF NEW.avatar_key IS NULL THEN
    v_idx := (abs(hashtext(coalesce(NEW.id::text, NEW.email, 'lockdin'))) % 16) + 1;
    NEW.avatar_key := 'lockdin-avatar-' || lpad(v_idx::text, 2, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_assign_default_profile_avatar ON public.profiles;
CREATE TRIGGER trg_assign_default_profile_avatar
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_default_profile_avatar();

UPDATE public.profiles
SET avatar_key = 'lockdin-avatar-' || lpad(((abs(hashtext(id::text)) % 16) + 1)::text, 2, '0')
WHERE avatar_key IS NULL;

-- 3. Private Storage bucket for sanitized WebP student profile photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'student-avatars',
  'student-avatars',
  false,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'];
