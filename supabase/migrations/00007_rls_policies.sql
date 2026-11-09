-- ============================================================================
-- LOCKD.IN Row Level Security (RLS) Policies & Helper Functions
-- File: 00007_rls_policies.sql
-- Description: Zero-trust RLS security rules for all tables with role-based
--              and approval-based access controls.
-- ============================================================================

-- ============================================================================
-- 1. SECURITY HELPER FUNCTIONS (SECURITY DEFINER)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_user_role(user_id UUID)
RETURNS TEXT AS $$
    SELECT role FROM public.profiles WHERE id = user_id;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.get_user_status(user_id UUID)
RETURNS TEXT AS $$
    SELECT status FROM public.profiles WHERE id = user_id;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.is_admin(user_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = user_id AND role = 'admin' AND status = 'approved'
    );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.is_moderator(user_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = user_id AND role IN ('admin', 'moderator') AND status = 'approved'
    );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.is_approved(user_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = user_id AND status = 'approved'
    );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ============================================================================
-- 2. ENABLE RLS ON ALL TABLES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_topic_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resource_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prompt_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rescue_kits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rescue_kit_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topper_advice ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offline_packs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.doubt_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doubt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doubt_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doubt_reports ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_answers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.battle_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_answers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaderboard_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. PROFILES POLICIES
-- ============================================================================

CREATE POLICY "profiles_select_own_or_approved" ON public.profiles
    FOR SELECT TO authenticated
    USING (
        id = auth.uid()
        OR is_public = TRUE
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "profiles_update_own" ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (
        id = auth.uid()
        -- Prevent privilege escalation: user cannot change their own role or status
        AND role = (SELECT role FROM public.profiles WHERE id = auth.uid())
        AND status = (SELECT status FROM public.profiles WHERE id = auth.uid())
    );

CREATE POLICY "profiles_admin_all" ON public.profiles
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

-- ============================================================================
-- 4. ACADEMIC CURRICULUM POLICIES (SUBJECTS, UNITS, TOPICS)
-- ============================================================================

CREATE POLICY "subjects_read_published" ON public.subjects
    FOR SELECT TO authenticated
    USING (status = 'published' OR public.is_admin(auth.uid()));

CREATE POLICY "subjects_admin_crud" ON public.subjects
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "units_read" ON public.units
    FOR SELECT TO authenticated
    USING (TRUE);

CREATE POLICY "units_admin_crud" ON public.units
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "topics_read" ON public.topics
    FOR SELECT TO authenticated
    USING (TRUE);

CREATE POLICY "topics_admin_crud" ON public.topics
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "topic_progress_own" ON public.student_topic_progress
    FOR ALL TO authenticated
    USING (student_id = auth.uid())
    WITH CHECK (student_id = auth.uid());

-- ============================================================================
-- 5. CONTENT POLICIES (RESOURCES, PROMPTS, RESCUE KITS, TOPPER ADVICE)
-- ============================================================================

CREATE POLICY "resources_read_approved" ON public.resources
    FOR SELECT TO authenticated
    USING (
        (status = 'published' AND public.is_approved(auth.uid()))
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "resources_admin_crud" ON public.resources
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "prompts_read_approved" ON public.prompt_templates
    FOR SELECT TO authenticated
    USING (
        (status = 'published' AND public.is_approved(auth.uid()))
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "prompts_admin_crud" ON public.prompt_templates
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "rescue_kits_read_approved" ON public.rescue_kits
    FOR SELECT TO authenticated
    USING (
        (status = 'published' AND public.is_approved(auth.uid()))
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "rescue_kits_admin_crud" ON public.rescue_kits
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "rescue_items_read_approved" ON public.rescue_kit_items
    FOR SELECT TO authenticated
    USING (public.is_approved(auth.uid()) OR public.is_admin(auth.uid()));

CREATE POLICY "rescue_items_admin_crud" ON public.rescue_kit_items
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "toppers_read_approved" ON public.topper_advice
    FOR SELECT TO authenticated
    USING (
        (status = 'published' AND public.is_approved(auth.uid()))
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "toppers_submit_approved" ON public.topper_advice
    FOR INSERT TO authenticated
    WITH CHECK (public.is_approved(auth.uid()));

CREATE POLICY "toppers_admin_crud" ON public.topper_advice
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "offline_packs_read" ON public.offline_packs
    FOR SELECT TO authenticated
    USING (
        (status = 'published' AND public.is_approved(auth.uid()))
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "offline_packs_admin_crud" ON public.offline_packs
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

-- ============================================================================
-- 6. DOUBT DROP POLICIES
-- ============================================================================

CREATE POLICY "doubt_posts_read" ON public.doubt_posts
    FOR SELECT TO authenticated
    USING (status != 'flagged' OR public.is_moderator(auth.uid()));

CREATE POLICY "doubt_posts_insert" ON public.doubt_posts
    FOR INSERT TO authenticated
    WITH CHECK (public.is_approved(auth.uid()) AND author_id = auth.uid());

CREATE POLICY "doubt_posts_update" ON public.doubt_posts
    FOR UPDATE TO authenticated
    USING (author_id = auth.uid() OR public.is_moderator(auth.uid()));

CREATE POLICY "doubt_answers_read" ON public.doubt_answers
    FOR SELECT TO authenticated
    USING (status = 'visible' OR public.is_moderator(auth.uid()));

CREATE POLICY "doubt_answers_insert" ON public.doubt_answers
    FOR INSERT TO authenticated
    WITH CHECK (public.is_approved(auth.uid()) AND author_id = auth.uid());

CREATE POLICY "doubt_answers_update" ON public.doubt_answers
    FOR UPDATE TO authenticated
    USING (author_id = auth.uid() OR public.is_moderator(auth.uid()));

CREATE POLICY "doubt_votes_crud" ON public.doubt_votes
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "doubt_reports_insert" ON public.doubt_reports
    FOR INSERT TO authenticated
    WITH CHECK (reported_by = auth.uid());

CREATE POLICY "doubt_reports_mod" ON public.doubt_reports
    FOR ALL TO authenticated
    USING (public.is_moderator(auth.uid()));

-- ============================================================================
-- 7. QUIZ POLICIES
-- ============================================================================

CREATE POLICY "question_bank_read" ON public.question_bank
    FOR SELECT TO authenticated
    USING (status = 'approved' OR public.is_admin(auth.uid()));

CREATE POLICY "question_bank_admin_crud" ON public.question_bank
    FOR ALL TO authenticated
    USING (public.is_admin(auth.uid()));

CREATE POLICY "quiz_attempts_user" ON public.quiz_attempts
    FOR ALL TO authenticated
    USING (user_id = auth.uid() OR public.is_admin(auth.uid()))
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "quiz_answers_user" ON public.quiz_answers
    FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.quiz_attempts
            WHERE id = quiz_answers.attempt_id AND user_id = auth.uid()
        ) OR public.is_admin(auth.uid())
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.quiz_attempts
            WHERE id = quiz_answers.attempt_id AND user_id = auth.uid()
        )
    );

-- ============================================================================
-- 8. BATTLE ARENA POLICIES
-- ============================================================================

CREATE POLICY "battle_rooms_read" ON public.battle_rooms
    FOR SELECT TO authenticated
    USING (
        status IN ('waiting', 'ready')
        OR created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.battle_participants
            WHERE room_id = battle_rooms.id AND user_id = auth.uid()
        )
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "battle_rooms_create" ON public.battle_rooms
    FOR INSERT TO authenticated
    WITH CHECK (public.is_approved(auth.uid()) AND created_by = auth.uid());

CREATE POLICY "battle_rooms_update" ON public.battle_rooms
    FOR UPDATE TO authenticated
    USING (
        created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.battle_participants
            WHERE room_id = battle_rooms.id AND user_id = auth.uid()
        )
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "battle_participants_read" ON public.battle_participants
    FOR SELECT TO authenticated
    USING (TRUE);

CREATE POLICY "battle_participants_join" ON public.battle_participants
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid() AND public.is_approved(auth.uid()));

CREATE POLICY "battle_participants_update" ON public.battle_participants
    FOR UPDATE TO authenticated
    USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "battle_questions_read" ON public.battle_questions
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.battle_participants
            WHERE room_id = battle_questions.room_id AND user_id = auth.uid()
        )
        OR public.is_admin(auth.uid())
    );

CREATE POLICY "battle_answers_crud" ON public.battle_answers
    FOR ALL TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.battle_rooms
            WHERE id = battle_answers.room_id AND status = 'completed'
            AND EXISTS (
                SELECT 1 FROM public.battle_participants
                WHERE room_id = battle_answers.room_id AND user_id = auth.uid()
            )
        )
        OR public.is_admin(auth.uid())
    )
    WITH CHECK (user_id = auth.uid());

-- ============================================================================
-- 9. GAMIFICATION, BOOKMARKS, LOGS, TOURNAMENTS & INVITATIONS
-- ============================================================================

CREATE POLICY "achievements_read" ON public.achievements
    FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "user_achievements_read" ON public.user_achievements
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "xp_events_read" ON public.xp_events
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "leaderboard_periods_read" ON public.leaderboard_periods
    FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "tournaments_read" ON public.tournaments
    FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "tournaments_admin" ON public.tournaments
    FOR ALL TO authenticated USING (public.is_admin(auth.uid()));

CREATE POLICY "tournament_parts_read" ON public.tournament_participants
    FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "tournament_parts_join" ON public.tournament_participants
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid() AND public.is_approved(auth.uid()));

CREATE POLICY "tournament_matches_read" ON public.tournament_matches
    FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "invitations_admin" ON public.invitations
    FOR ALL TO authenticated USING (public.is_admin(auth.uid()));

CREATE POLICY "invitations_read_code" ON public.invitations
    FOR SELECT TO authenticated USING (uses_remaining > 0);

CREATE POLICY "bookmarks_own" ON public.bookmarks
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

CREATE POLICY "announcements_read" ON public.announcements
    FOR SELECT TO authenticated
    USING (is_active = TRUE OR public.is_admin(auth.uid()));

CREATE POLICY "announcements_admin" ON public.announcements
    FOR ALL TO authenticated USING (public.is_admin(auth.uid()));

CREATE POLICY "feature_settings_read" ON public.feature_settings
    FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "feature_settings_admin" ON public.feature_settings
    FOR ALL TO authenticated USING (public.is_admin(auth.uid()));

CREATE POLICY "admin_logs_admin" ON public.admin_audit_logs
    FOR ALL TO authenticated USING (public.is_admin(auth.uid()));

CREATE POLICY "ai_logs_read" ON public.ai_usage_logs
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

CREATE POLICY "ai_logs_insert" ON public.ai_usage_logs
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid());

