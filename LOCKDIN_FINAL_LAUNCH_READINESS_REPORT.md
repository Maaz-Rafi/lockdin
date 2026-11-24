# LOCKD.IN Final Launch Readiness Report

**Date:** 24 November 2026
**Decision:** **BLOCKED — ACCESS OR EVIDENCE MISSING**
**Scope:** Local source review, safe admin overview fix, local tests/build, and read-only release planning. No hosted database, Vercel setting, Production data, payment, AI provider, or deployment was changed.

## Decision summary

The local application compiles and the local unit, synthetic authentication, XP, workspace and Playwright guard suites pass. The full student/admin workflow audit is documented in [LOCKDIN_FULL_FUNCTIONALITY_REPORT.md](LOCKDIN_FULL_FUNCTIONALITY_REPORT.md). The admin overview no longer treats a confirmed missing optional module table as a failure of the entire overview, and it still reports genuine schema, permission, and database errors. Its existing admin authorization call remains the first operation in the route.

LOCKD.IN is **not cleared for Production**. Current Production/Staging schema, backup/restore readiness, Vercel deployment and environment scopes, hosted student/admin journeys, provider/payment configuration, and operational monitoring could not be independently verified in this session. Several database gaps below are owner-reported and need fresh read-only confirmation.

## Workstream status

| Workstream | Status | Evidence / remaining gap |
|---|---|---|
| Admin overview compatibility fix | **Complete locally** | Optional tables now have explicit availability states; real errors still return 503. Admin authorization is unchanged. Regression coverage added. |
| Local authentication, learning, XP tests | **Complete locally** | Auth 10/10; synthetic auth integration passed; learning 81/81; XP 7/7; synthetic XP browser and workspace browser tests passed. |
| TypeScript / lint / production build | **Complete locally** | TypeScript exit 0. ESLint exit 0, 0 errors and 3 warnings. Next.js build passed and generated all 111 static pages. |
| Full Student/Admin functionality audit | **Blocked for end-to-end launch verification** | Route/API/database matrix and blockers are in `LOCKDIN_FULL_FUNCTIONALITY_REPORT.md`. Anonymous guards and synthetic/browser suites pass; signed-in two-account workflows, hosted data, worker and Realtime remain unverified. |
| GitHub/Vercel pre-push baseline | **Verified before this commit** | GitHub branch and local HEAD both pointed to `f37b429a4cac2e35499c7b3a38bce25135e0e9e5`; its Vercel Preview was `lockdin-mi6fy23tr-hukum-sarkars-projects.vercel.app`, Ready. This is the baseline only; verify the new post-push SHA and URL separately. |
| Protected Preview and hosted routes | **Not tested** | Current commit's Preview is protected. No authorized student/admin browser session was used; the prior `f37b429a…` deployment is not a substitute for checking the new Preview. |
| Production/Staging schema comparison | **Blocked** | Supabase CLI returned `AccessTokenRequiredError` for project listing; no current remote catalog or migration ledger was fetched. |
| Production database backup/restore | **Not complete** | No verified Production backup or isolated restore rehearsal is available. The older Staging export is not a Production recovery point and is not fully restore-verified. |
| Semester Management in Production | **Not tested** | Production object presence is owner-reported absent. Do not apply until schema/ledger and backup are verified. |
| Membership and student API compatibility | **Blocked / critical** | Source calls `membership_for_student` for protected student APIs. Production membership objects are owner-reported missing; current Production RPC/table state is unverified. Do not bypass this check. |
| Syllabus/Notes Vault compatibility | **Blocked / critical** | Source catalog reads the syllabus document relation; `syllabus_revisions.document_id` is owner-reported missing in Production. Verify exact schema and private Storage access. |
| Razorpay Test Mode / Premium entitlement | **Checkout disabled; transactions not tested** | Read-only Vercel Preview variable inventory has no `MEMBERSHIP_CHECKOUT_ENABLED`; Test Mode and Razorpay variables are present but cannot open checkout without the missing gate. No payment was made. |
| AI System 2.0 | **Blocked / not live-tested** | Preview inventory lacks academic-run and student-provider approval flags. Student AI remains subject to provider, eligibility, budget and schema gates. No paid request was sent. The adult timestamp migration remains unapplied; its value would record an admin action, not prove age or guardian consent. |
| Free Launch | **Not tested** | No campaign was activated. Current staging/Production migration ledger and campaign state were not read. |
| Worker, schedules, monitoring, rollback | **Not verified** | Local worker doctor/test are blocked because `.venv-worker` dependencies are absent; no hosted worker/cron/logging/alert or rollback drill was inspected. |
| Commercial hosting within ₹2,000–₹3,000/year | **Not evaluated** | No current provider-price comparison or workload estimate was verified; no purchase or plan change is recommended from this evidence. |

## Admin overview fix

The previous `/api/admin/overview` executed core student/material queries and optional Battle Arena, question-bank, feedback, and community queries in one `Promise.all`, then failed the whole endpoint if any query returned an error. A missing optional relation could therefore take down the Admin Control Center even when core profile, subject, and resource data were available.

The fix classifies a missing optional relation only for PostgreSQL `42P01`, or PostgREST `PGRST205` naming the exact expected table. All queries for that optional relation must agree it is missing. Permission failures, missing columns, unrelated schema-cache failures, partial results, and other errors remain errors and still produce the existing 503 response. Unavailable counts are `null` with an explicit availability status; they are not shown as zero. The UI labels missing modules and disables links to their unavailable queues.

`adminContext(request)` remains the first route operation. No authentication, role, RLS, or grant check was relaxed. This is a local code fix only; hosted behavior is not claimed until the code is deployed and checked with an authorized admin account.

## Database evidence and known dependencies

The supplied earlier comparison reports Production project `cbspfkhtjigovxjhfrst` at 11 migration records / 29 public tables and Staging `hlhjukqalaprooxxqqje` at 31 migration records / 89 public tables. It reports 60 more public tables in Staging and missing Production columns `profiles.academic_semester_id` and `syllabus_revisions.document_id`, plus missing membership, AI, Community, Battle Arena, Rescue Kit, notifications, and task objects. These numbers and names are **owner-reported, not independently re-read here**. Name/count differences alone do not establish migration equivalence.

Two source dependencies make this especially important:

- `studentContext()` calls `membership_for_student` and fails closed when the RPC errors. Keep student approval and membership enforcement intact. Disabling checkout alone does not remove this runtime dependency.
- `catalog()` selects the syllabus document relationship. A missing `syllabus_revisions.document_id` or related object can break catalog loading. The narrowly scoped legacy semester fallback does not cover syllabus/progress query failures.

The prepared [read-only audit SQL](LOCKDIN_PRODUCTION_READ_ONLY_AUDIT.sql) contains 13 catalog/aggregate `SELECT` statements. Review confirmed no DDL, DML, migration repair, or explicit mutating RPC invocation. It does not select student rows or reveal secrets. Its `storage.objects` aggregate may scan metadata; run during low traffic. Before running it, confirm the project reference in the Supabase Dashboard because the script itself does not prove which project is selected.

## Backup assessment

The previously inspected private Staging folder was `C:\Users\MAAZ RAFI\AppData\Local\LOCKD.IN Private Backups\staging-20261119-144419`:

| File | Prior validation | Limitation |
|---|---|---|
| `schema.sql` | Nonempty, 371,938 bytes; readable SQL. | No restore rehearsal. |
| `data.sql` | Nonempty, 375,036 bytes; readable export. It contained Auth and Storage metadata blocks in that export. | Contains sensitive Auth data and must remain private. Storage object bytes are not in the SQL dump. Export options/provenance need review. |
| `roles.sql` | Nonempty, 297 bytes. | Only a few `ALTER ROLE` lines; not a demonstrated complete role/grant recovery set. |
| `migration-history-schema.sql` | Nonempty, 1,116 bytes; ledger table definition found. | Does not prove a complete current ledger. |
| `migration-history-data.sql` | Nonempty, 341,386 bytes. | Mixed application DDL/data rather than a clean history-only export; not reliable as the sole migration-ledger recovery source. |

The dump reported circular foreign-key warnings. No isolated restore rehearsal was completed; the environment had no working Docker daemon access and no `psql`/`pg_restore`. Auth provider settings and Storage object files are not covered by these SQL exports. **Recovery readiness is not demonstrated.** Create a fresh Production backup and rehearse it in an isolated environment before any Production write.

## Local verification results

All commands were run sequentially. The final TypeScript, lint, and build checks were repeated after the last UI edit.

| Check | Result |
|---|---|
| `npm run test:auth` | PASS — 10 tests |
| `npm run test:auth:integration` | PASS — synthetic in-memory Supabase; auth, approval, account isolation, API guards and callback behavior |
| `npm run test:learning` | PASS — 81 tests |
| `npm run test:xp` | PASS — 7 tests |
| `npm run test:xp:browser` | PASS — synthetic catalog and cross-context XP browser flow |
| `npm run test:workspace` | PASS — synthetic desktop/mobile layout and workspace interactions |
| Playwright E2E | PASS — 26 desktop/mobile tests for public routes, login layout, student/admin route guards and API denial |
| `tsc --noEmit` | PASS — no diagnostics |
| `npm run lint` | PASS — 0 errors, 3 warnings: default export style in `postcss.config.mjs`; unused `citations` in `src/lib/rag/knowledge-base.ts`; unused `teacherFile` in `tests/learning/live.mjs` |
| `npm run build` | PASS — Next.js 16.4.5 compiled, TypeScript completed, and 111 static pages generated |
| `npm run security:approvals` | PASS — no approval secret found in scanned client assets, logs or Git worktree; no secret values printed |
| `npm run worker:doctor`, `npm run test:worker` | BLOCKED — `.venv-worker` and worker requirements are not installed |
| Rescue, Community/Study Rooms, Battle two-player integration | BLOCKED — required isolated disposable local Supabase profile unavailable; no test data or local stack was changed |

The synthetic Playwright and workspace checks provide local browser coverage, but do not prove remote database compatibility, hosted authentication, live provider behavior, payment settlement, authenticated mobile journeys, or two-account Realtime behavior. See [the complete functionality matrix](LOCKDIN_FULL_FUNCTIONALITY_REPORT.md).

## Release decision

**BLOCKED — ACCESS OR EVIDENCE MISSING.** Do not promote or modify Production yet. The next necessary evidence is a fresh read-only schema/ledger comparison for the exact two project IDs, a verified Production backup/restore rehearsal, and authorized hosted Preview checks. The detailed sequence and owner steps are in [the Production minimum migration plan](LOCKDIN_PRODUCTION_MINIMUM_MIGRATION_PLAN.md), [the release runbook](LOCKDIN_PRODUCTION_RELEASE_RUNBOOK.md), and [remaining manual actions](LOCKDIN_REMAINING_MANUAL_ACTIONS.md).
