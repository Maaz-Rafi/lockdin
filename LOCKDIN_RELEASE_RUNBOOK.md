# LOCKD.IN Production Release Runbook

**Current Release State:** **NO-GO for Production** until all gating checks below pass.  
**Authoritative Branch:** `antigravity/final-launch`  
**Production Target:** <https://lockdin-iota.vercel.app/> / Supabase `cbspfkhtjigovxjhfrst`  
**Staging Target:** Supabase `hlhjukqalaprooxxqqje`

---

## 1. Pre-Release Freeze & Identity Verification

1. Confirm `origin/antigravity/final-launch` HEAD matches the tested release candidate SHA.
2. Confirm Vercel Preview (`antigravity/final-launch`) is **Ready** and its build log confirms `Verified the staging database and Preview key scopes.` from `scripts/check-preview-database.mjs`.
3. Never run Supabase CLI commands from the legacy `lockdin` checkout or `chapter-supabase`.

## 2. Read-Only Schema & Ledger Audit

1. Open Supabase Dashboard for **Production (`cbspfkhtjigovxjhfrst`)** → SQL Editor.
2. Run `LOCKDIN_VERIFIED_READ_ONLY_AUDIT.sql` (SELECT-only). Save migration versions, table/RLS/policy/grant summaries, Storage bucket metadata, and aggregate counts privately.
3. Repeat for **Staging (`hlhjukqalaprooxxqqje`)**.
4. Confirm exact reconciliation against `LOCKDIN_PRODUCTION_MIGRATION_PACKAGE.md`.

## 3. Backup, Storage Export & Isolated Restore Gate

1. Record Supabase Production **Database → Backups** plan, latest snapshot timestamp, and retention window.
2. Export a fresh Production logical backup (`roles.sql`, `schema.sql`, `data.sql`) outside Git.
3. Separately export all private Storage objects from the 4 private Production buckets (`learning-originals`, `learning-previews`, `study-private-originals`, `study-private-previews`) with a SHA-256 manifest. Never make any bucket public.
4. Export/document Auth provider URLs, Google OAuth redirect allowlists, and edge/worker schedules.
5. Restore the SQL backup and Storage manifest into an isolated local PostgreSQL 17 / Supabase CLI environment and verify schema, RLS, grants, and aggregate row counts. **Stop if restore is not proven.**

## 4. Staging & Preview Acceptance Gate

1. **Staging Migration (`hlhjukqalaprooxxqqje` only):** `20261125194841_ai_adult_eligibility.sql` is **already applied** (do not re-apply). After administrator approval, apply `supabase/migrations/20261125120000_study_room_authoritative_timer.sql` in Staging SQL Editor and verify:
   - Columns on `public.hub_spaces`: `SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='hub_spaces' AND column_name LIKE 'timer_%' ORDER BY column_name;` (expect 5 rows: `timer_duration_seconds`, `timer_ends_at`, `timer_remaining_seconds`, `timer_started_at`, `timer_state`).
   - Functions & grants: `SELECT routine_name, grantee, privilege_type FROM information_schema.role_routine_grants WHERE routine_schema='public' AND routine_name IN ('hub_room_timer','hub_room_timer_change') ORDER BY routine_name, grantee;` (expect `service_role` `EXECUTE` only; `anon`/`authenticated`/`PUBLIC` absent).
2. **Staging QA Campaign Activation:** Sign in as Admin on the Preview, open `/admin/settings` → **Free Launch Access**, configure a short Staging-only QA window, and click Save (never insert manual grants or disable RLS).
3. Run `LOCKDIN_AUTHENTICATED_PREVIEW_ACCEPTANCE.md` on the protected Vercel Preview with dedicated synthetic accounts (Admin, Approved Student A, Approved Student B, Pending Student).
4. Run two-account Staging acceptance for:
   - **Community Hub:** channel messaging, realtime delivery, replies, reactions, moderation, private channel denial.
   - **Study Rooms:** room creation, invite join, server-authoritative timer (`start`/`pause`/`resume`/`reset`), reconnection, host transfer/leave.
   - **Battle Arena:** 1v1 match creation, join, identical question snapshot, synchronized timer, server scoring, XP persistence, reconnection.
5. Keep AI providers (`LOCKDIN_OPENAI_LIVE_APPROVED`, `LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED`, `LOCKDIN_GEMINI_APP_USE_APPROVED`) and Razorpay checkout disabled unless separately approved.

## 5. Production Migration & Deployment Window

1. Obtain explicit adult project-owner approval for the exact migration list, maintenance window, and rollback plan.
2. Apply the approved additive migration batches from `LOCKDIN_PRODUCTION_MIGRATION_PACKAGE.md` in order; stop immediately on any error.
3. Re-run `LOCKDIN_VERIFIED_READ_ONLY_AUDIT.sql` to verify 34 migration rows, `membership_for_student(uuid)`, `public=false` on all Storage buckets, and preserved aggregate counts.
4. Verify Vercel Production environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, OAuth callback URLs, worker token hash) without exposing values.
5. Promote/deploy the verified release commit to Production and run post-deploy smoke checks (landing page 200, anonymous API 401, admin login, approved student login, pending student block, protected PDF preview/download).

## 6. Rollback Procedure

- **Application:** Redeploy the previous known-good Vercel Production deployment (`master` / `50d345f` or prior verified SHA) if schema-compatible.
- **Database:** Prefer a reviewed forward corrective migration. Only restore the pre-migration backup + Storage export under an approved incident procedure.
- **Payments / AI:** Disable feature flags and provider credentials immediately in Vercel environment variables.
