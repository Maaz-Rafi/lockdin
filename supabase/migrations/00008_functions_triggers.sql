-- ============================================================================
-- LOCKD.IN Database Triggers & Functions
-- File: 00008_functions_triggers.sql
-- Description: Automated updated_at triggers and auth.users -> profiles sync.
-- ============================================================================

-- ============================================================================
-- 1. UPDATED_AT TRIGGER FUNCTION
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply to all tables with updated_at
DO $$
DECLARE
    t text;
    tables text[] := ARRAY[
        'profiles', 'subjects', 'units', 'topics', 'announcements',
        'feature_settings', 'resources', 'prompt_templates', 'rescue_kits',
        'rescue_kit_items', 'topper_advice', 'offline_packs', 'doubt_posts',
        'doubt_answers', 'question_bank', 'battle_rooms', 'tournaments',
        'tournament_matches'
    ];
BEGIN
    FOREACH t IN ARRAY tables LOOP
        EXECUTE format('
            DROP TRIGGER IF EXISTS tr_%s_updated_at ON public.%s;
            CREATE TRIGGER tr_%s_updated_at
                BEFORE UPDATE ON public.%s
                FOR EACH ROW
                EXECUTE FUNCTION public.handle_updated_at();
        ', t, t, t, t);
    END LOOP;
END;
$$;

-- ============================================================================
-- 2. AUTH.USERS -> PUBLIC.PROFILES PROFILE SYNCHRONIZATION
-- Creates a pending student profile whenever a user logs in via Google OAuth.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    user_full_name TEXT;
    user_avatar TEXT;
    user_nickname TEXT;
BEGIN
    user_full_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1)
    );
    user_avatar := NEW.raw_user_meta_data->>'avatar_url';
    user_nickname := split_part(user_full_name, ' ', 1);

    INSERT INTO public.profiles (
        id,
        email,
        full_name,
        nickname,
        avatar_url,
        semester,
        role,
        status,
        onboarding_completed,
        is_public,
        created_at,
        updated_at
    )
    VALUES (
        NEW.id,
        NEW.email,
        user_full_name,
        user_nickname,
        user_avatar,
        1,
        'student',
        'pending',  -- Default requires admin approval or invite redemption
        FALSE,
        FALSE,
        now(),
        now()
    )
    ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url),
        updated_at = now();

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger on auth.users insert
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 3. ADMIN BOOTSTRAP PROCEDURE
-- Secure one-time bootstrap function callable with a valid target user ID.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.bootstrap_admin(target_user_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
    admin_exists BOOLEAN;
BEGIN
    -- Check if an approved admin already exists
    SELECT EXISTS (
        SELECT 1 FROM public.profiles WHERE role = 'admin' AND status = 'approved'
    ) INTO admin_exists;

    -- Only permit bootstrap if no active admin is found or if forced by superuser
    IF admin_exists THEN
        RAISE EXCEPTION 'Admin user already exists. Use the Admin Control Center to grant roles.';
    END IF;

    UPDATE public.profiles
    SET role = 'admin',
        status = 'approved',
        onboarding_completed = TRUE,
        updated_at = now()
    WHERE id = target_user_id;

    -- Record audit log
    INSERT INTO public.admin_audit_logs (
        admin_id, action, entity_type, entity_id, details
    ) VALUES (
        target_user_id, 'BOOTSTRAP_INITIAL_ADMIN', 'profiles', target_user_id,
        jsonb_build_object('timestamp', now(), 'type', 'first_time_bootstrap')
    );

    RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

