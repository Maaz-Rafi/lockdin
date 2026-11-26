# LOCKD.IN — Codex-to-Antigravity Handover (26 November 2026)

**Authoritative worktree:** `C:\Users\MAAZ RAFI\Downloads\Study Builder\lockdin-antigravity`  
**Branch:** `antigravity/final-launch`  
**Latest remote-synced commit at takeover:** `bd8cbeebd570933a461684ac8d24a00b417d3264` (`Fix OpenAI Preview AI routing`, 1 commit ahead of `56cb53955557963363b91cb09c96dd5a6ff7ef13`)  
**Production URL:** <https://lockdin-iota.vercel.app/>  
**Last verified Preview URL:** <https://lockdin-97z9eiav1-hukum-sarkars-projects.vercel.app/> (and branch alias <https://lockdin-git-antigravity-final-launch-hukum-sarkars-projects.vercel.app/>)  
**Supabase Production ref:** `cbspfkhtjigovxjhfrst` (PostgreSQL 17.11)  
**Supabase Staging ref:** `hlhjukqalaprooxxqqje` (PostgreSQL 17.11)  

---

## 1. Repository & Checkout Reconciliation

| Checkout / Worktree | Branch | HEAD | Notes |
|---|---|---|---|
| `lockdin-antigravity` | `antigravity/final-launch` | `bd8cbee` | **Authoritative worktree.** Contains all latest Codex commits plus 4 modified historical report headers and 21 untracked Codex audit/runbook reports. |
| `lockdin` | `master` | `cd2754f` | Older checkout (`origin/master` behind 3); Supabase link points to Production. **Do not run Supabase commands here.** |
| `lockdin/.worktrees/ai-system-2` | `codex/ai-final-verification` | `bc1295b` | Ancestor of `antigravity/final-launch`. |
| `lockdin/.worktrees/premium-staging` | `codex/premium-staging` | `8a5a428` | Earlier Premium staging checkpoint; superseded by `antigravity/final-launch`. |

---

## 2. What Codex Built & Changed (`bc1295b..bd8cbee`)

1. **Admin Overview, Audit Logs & Free Launch Management (`80bf4fd`, `572c6db`):**
   - Real database-backed Admin Overview (`src/app/api/admin/overview/route.ts`) with explicit availability states instead of false zeros.
   - Admin-controlled Free Launch campaign (`20261120120000_free_launch_management.sql`, `src/app/api/admin/free-launch/route.ts`).
2. **Academic Semesters & Syllabus Documents (`68aeacb`, `9f56047`):**
   - Semester management (`20261118000000_academic_semesters.sql`) with UUID validation fix for non-RFC PostgreSQL UUIDs and graceful fallback when semester tables are absent.
   - Syllabus document attachment and download flow (`20261114061850_syllabus_documents.sql`).
3. **Membership & Razorpay Test Mode Safeguards (`497981a`, `f249118`):**
   - Allowlisted staging Razorpay test accounts (`src/lib/billing/server.ts`, `src/app/api/student/membership/route.ts`).
   - Reduced duplicate student route polling and proxy profile lookups (`src/proxy.ts`).
4. **AI Provider Gating & OpenAI Preview Routing (`49506bd`, `538f61c`, `bd8cbee`):**
   - `src/lib/ai/student-runtime-policy.mjs` and `src/lib/ai/gateway.ts`: Gemini blocked for students and gated by `LOCKDIN_GEMINI_APP_USE_APPROVED`; OpenAI gated by staging project, `LOCKDIN_OPENAI_LIVE_APPROVED`, `LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED`, and adult verification (`20261125194841_ai_adult_eligibility.sql`, `profiles.ai_age_verified_at`).
5. **Community, Study Rooms & Battle Arena (`0d8e31c`, `6f107aa`, `f37b429`):**
   - Realtime channel repairs and server-authoritative Study Room timer (`20261125120000_study_room_authoritative_timer.sql`, `hub_room_timer`, `hub_room_timer_change`).
   - Battle Arena UI alignment and server-authoritative match flow (`src/lib/learning/battles.ts`, `src/components/battles/Battles.tsx`).
6. **Release Verification & Audits (`56cb539` + untracked reports):**
   - Produced security, backup, migration, and readiness audits, plus `LOCKDIN_VERIFIED_READ_ONLY_AUDIT.sql` and `scripts/check-preview-database.mjs`.

---

## 3. Critical Migration & Compatibility Problems

- **Production (`cbspfkhtjigovxjhfrst`):** 11 recorded migrations (matches repository files #1–#11). Missing 23 subsequent migrations (#12–#34).
- **Hard Production blockers:** `studentContext()` calls `public.membership_for_student(uuid)` and fails closed; `publishedSyllabus()` selects `syllabus_documents` via `syllabus_revisions.document_id`; `profiles.academic_semester_id` and `profiles.ai_age_verified_at` are absent.
- **Staging (`hlhjukqalaprooxxqqje`):** 31 recorded migrations with timestamp/name drift (including a combined `membership_reconciliation_purchase_notification` entry) and missing the two newest migrations (`20261125120000_study_room_authoritative_timer.sql`, `20261125194841_ai_adult_eligibility.sql`).
- **Backup/Restore:** November 23 Production SQL backup (`roles.sql`, `schema.sql`, `data.sql`) hashes verified, but full restore has **not** been proven (Supabase `roles.sql` alters `supabase_admin`; `data.sql` expects `auth.audit_log_entries.ip_address`; Storage private object bytes for 141 objects across 4 private buckets are not in SQL dumps).

---

## 4. Antigravity Handover Fixes Applied (26 November 2026)

- Fixed `playwright.config.ts`, `tests/auth/integration.mjs`, and `tests/xp/browser.mjs` so Playwright uses bundled Chromium by default on Windows instead of forcing `channel: 'msedge'` (which previously caused Edge pipe crashes).
- Cleaned up unused `citations` variable warning in `src/lib/rag/knowledge-base.ts` (line 281).
- Completed full DB requirement cross-reference (`72` tables and `84` RPCs in `src/` vs `11` Production baseline migrations) and consolidated the Production migration package, readiness report, and release runbook.

---

## 5. Remaining Actions Before Production Launch

1. Obtain a fresh Production backup + separate private Storage byte export (4 buckets, 141 objects) and prove a full restore in an isolated PostgreSQL 17 / Supabase CLI environment.
2. Reconcile and approve the exact Production migration sequence from `LOCKDIN_PRODUCTION_MIGRATION_PACKAGE.md` (do **not** use `db push --include-all`).
3. Run signed-in Vercel Preview acceptance (`LOCKDIN_AUTHENTICATED_PREVIEW_ACCEPTANCE.md`) and two-account Staging acceptance for Community, Study Rooms, and Battle Arena.
4. Keep AI providers and Razorpay Live checkout disabled until explicit adult owner approval and configuration verification.
