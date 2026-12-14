-- Store authenticated student's explicit theme override ('light' or 'dark').
-- NULL means follow device/OS prefers-color-scheme silently until manually changed.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS theme_preference text
  CHECK (theme_preference IN ('light', 'dark'));

GRANT UPDATE (nickname, is_public, theme_preference) ON public.profiles TO authenticated;
