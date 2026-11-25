# LOCKD.IN Final Launch Readiness

**Verified:** 25 November 2026
**Decision:** **NOT READY FOR PRODUCTION**
**Worktree:** `C:\Users\MAAZ RAFI\Downloads\Study Builder\lockdin-antigravity`
**Branch / feature commit:** `antigravity/final-launch` / `0d8e31c0ed8c8ac118a6f7fd55b40b2f2ea290b3`

## Current release identity

- GitHub/Vercel branch Preview commit: `0d8e31c0ed8c8ac118a6f7fd55b40b2f2ea290b3`.
- Vercel deployment: `dpl_ELMozBxLoy1Mqa1MNtYmrhSnuF7w`, **Ready**, branch `antigravity/final-launch`.
- Vercel-assigned URL: <https://lockdin-4w5wcpeok-hukum-sarkars-projects.vercel.app/>.
- Verified branch alias: <https://lockdin-git-antigravity-final-launch-hukum-sarkars-projects.vercel.app/>.
- The current deployment was not fetched through an authenticated browser. The Vercel URL was not resolvable from this execution environment; a protected-URL fetch would create a temporary access share, so that path was not used. Current public page accessibility, authenticated routes and hosted feature behavior are **not tested**. Ready does not establish public accessibility.
- No Production/Staging write, payment or provider request was made. The only deployment action planned for this mission is the separately authorized Preview-only branch push.

## Fresh read-only database evidence

| Evidence | Production `cbspfkhtjigovxjhfrst` | Staging `hlhjukqalaprooxxqqje` |
|---|---|---|
| Project health / PostgreSQL | Active healthy / 17.11 | Active healthy / 17.11 |
| Migration ledger | 11 | 31 |
| Repository migration files | 34 now (33 at the inspected base plus the local Study Room timer migration); first 11 baseline timestamp/name pairs matched Production | 34 now; historical timestamp drift and one combined membership record require reconciliation; timer migration is unapplied |
| Key required objects | `profiles`, `subjects`, `syllabus_revisions`; `membership_for_student` absent; `profiles.academic_semester_id` absent; `syllabus_revisions.document_id` absent | Semester tables, `student_tasks`, `rescue_settings`, and `ai_gateway_config` present; `profiles.academic_semester_id` and `membership_for_student` present; `profiles.ai_age_verified_at` absent |
| Storage | 4 buckets, all 4 private, 141 objects | 9 buckets, 135 objects |

Staging's latest aggregate catalog listed six subjects, 14 units, eight resources, 122 resource pages/chunks, and semester assignments. The aggregate listing included counts only; student records and document contents were not read. Rescue Kit remains unavailable: global schedule ended 16 November 2026; its only configured subject is disabled; zero enabled published subjects; four papers with zero active versions. No hosted setting was changed.

Production's missing membership RPC is a hard application compatibility blocker: `studentContext()` calls it and fails closed. The missing syllabus `document_id` is also a catalog/document compatibility blocker. Production must not be deployed against the current application until a reviewed, rehearsed migration plan and recovery point exist.

## Checks run in the Realtime repair continuation (25 November 2026)

| Check | Result |
|---|---|
| TypeScript (`npx tsc --noEmit`) | **PASS**, exit 0 on the Realtime/timer changes |
| ESLint (`npm run lint`) | **PASS**, exit 0; 3 existing warnings in postcss config, RAG knowledge-base and learning/live test |
| Auth unit suite | **PASS**, 10/10 |
| XP unit suite | **PASS**, 7/7 |
| Learning unit suite | **PASS**, 85/85, including Realtime, message-edit and timer contract/unit checks |
| Approval/secret scan | **PASS**; 263 client assets scanned, 0 approval-secret, client-asset, application-log, worktree or Git-blob matches; local env files are ignored and none is tracked |
| Optimized production build | **PASS**, exit 0; Next 16.4.5 compiled, TypeScript completed and 111 static pages generated |
| Community / Rooms / Battles two-account integration | **BLOCKED**; local Supabase CLI unavailable; Docker API permission denied; existing harness targets prohibited `chapter-supabase` |
| Hosted Staging two-account acceptance | **BLOCKED**; Staging kept read-only and QA campaign previously observed disabled; no authenticated accounts tested |
| Study Room timer migration | **PREPARED ONLY** as `20261125120000_study_room_authoritative_timer.sql`; not applied to Staging or Production |
| Worker tests | **BLOCKED**; `.venv-worker` absent |
| Fresh and Production-baseline migration rehearsal | **BLOCKED**; no approved isolated local Supabase runtime |
| Playwright desktop/mobile | **BLOCKED**; 8 API-oriented anonymous-denial checks passed, but 18 browser cases failed before app assertions because Windows Edge launch closed with a pipe error; the runner hung during teardown and had no final summary |
| Vercel deployment | **PASS**, exact feature commit `0d8e31c...` is Ready at `dpl_ELMozBxLoy1Mqa1MNtYmrhSnuF7w`; hosted page smoke test blocked by DNS/protection access |

These results are local checks against feature commit `0d8e31c0ed8c8ac118a6f7fd55b40b2f2ea290b3`. Earlier browser, integration and hosted check results refer to their recorded snapshots and are not substituted for the blocked Realtime acceptance.

## Security and provider configuration

- Supabase security advisors flagged 9 Production and 69 Staging RLS-enabled tables with no direct policies. RLS without policies denies direct `anon`/`authenticated` table access; this is not proof that every service-role-backed route or grant is safe. Review exposed grants and route ownership before launch.
- Staging's `public.public_announcement()` is intentionally callable by `anon` and `authenticated`, is `SECURITY DEFINER`, has an empty `search_path`, and returns only the latest sent, unexpired `audience='all'`, `public_home` announcement. The audited definition is narrowly read-only. Keep its returned content public by design and re-review before changing it.
- Leaked-password protection is disabled in both hosted projects (Supabase advisor warning).
- Preview environment names include Razorpay credentials and test-checkout flags, but no checkout enable flag was found. Mode, values, allowlist contents, or a transaction were not tested. No payment was attempted.
- Preview has provider-key names and `LOCKDIN_OPENAI_LIVE_APPROVED`; required academic-run/student-policy/Gemini-approval gates were not listed. No provider calls were made. Production contains a Gemini key name but no provider activation was performed.
- Production and Preview environment values were not decrypted. OAuth provider configuration and the Production project binding were not independently verified.

## Safe local repair completed

Updated the Staging worker's hard-coded Preview target to the current verified branch alias and corrected the workflow dispatch branch condition to `antigravity/final-launch`. The GitHub Action was not dispatched and no queue was processed. The Production worker setup helper was not run; it writes private local settings targeting the Production site.

## Release gate summary

| Workstream | Status | Evidence / next gate |
|---|---|---|
| Source identity / current Preview | **Complete** | Current SHA and Ready Preview confirmed through Git and Vercel metadata. |
| Local typecheck, build, core unit suites | **Complete** | Results above. |
| Lint / local integration / desktop and mobile E2E | **Blocked** | Tool invocations stalled or were interrupted; rerun in a stable CI/Windows runner and retain final exit summaries. |
| Signed-in Preview acceptance | **Blocked** | Requires the owner's Vercel browser session and separate authorized admin, approved, pending, and second-student accounts. |
| Production migration selection / rehearsal | **Blocked** | Supabase CLI unavailable; staging ledger contains drift and merged history; no restore rehearsal. |
| Production backup and rollback | **Blocked** | Four private buckets and 141 objects confirmed, but no Production backup/restore rehearsal; SQL-only backup does not preserve object bytes or provider settings. |
| Worker | **Blocked** | Staging target/branch corrected locally; dependencies, fixtures, private access, recovery, and hosted worker are unverified. |
| Payments / AI | **Not activated** | Checkout enable gate absent; no transaction. Student AI remains gated; no paid request. |
| Overall Production launch | **Blocked** | Database compatibility, recovery evidence, role-based hosted testing, worker and operational gates remain incomplete. |

The historical reports [`LOCKDIN_90_PERCENT_RELEASE_READINESS.md`](LOCKDIN_90_PERCENT_RELEASE_READINESS.md), [`LOCKDIN_PRODUCTION_RELEASE_PLAN.md`](LOCKDIN_PRODUCTION_RELEASE_PLAN.md), [`LOCKDIN_PRODUCTION_RELEASE_RUNBOOK.md`](LOCKDIN_PRODUCTION_RELEASE_RUNBOOK.md), and older rehearsal/audit reports are snapshots from prior commits. This report is the current source of truth for the evidence above.

## Next owner actions

1. Open the assigned Preview URL above in Chrome and authenticate with Vercel's normal sign-in if prompted. Run [`LOCKDIN_AUTHENTICATED_PREVIEW_ACCEPTANCE.md`](LOCKDIN_AUTHENTICATED_PREVIEW_ACCEPTANCE.md) with authorized synthetic accounts only; do not send passwords or cookies here.
2. Provide the environment with the official Supabase CLI 3.2.0 package through an approved installation/network source. Then complete the local-only isolated rehearsal; do not point the CLI at Production or Staging.
3. Before any Production write, obtain an independent Production backup and prove a restore in an isolated environment, including the separate private Storage objects. Approve an exact migration list and release window only after the rehearsal and access tests pass.

**Production is not safe to deploy. No migration or Production action is approved by this report.**
