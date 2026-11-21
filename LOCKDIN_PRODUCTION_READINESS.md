# LOCKD.IN Production Readiness

**Audit date:** 21 November 2026
**Overall status: NOT READY**

This is an evidence-based readiness snapshot. A code path or passing unit test does not establish that a hosted feature, staging database, provider account, or Production environment is configured correctly.

## Summary

| Workstream | Status | Evidence / remaining gate |
|---|---|---|
| Branch and source baseline | PASS | `antigravity/final-launch`; remote branch was verified at `49506bd10dad9158a956cdec18effa12637799d8` before this audit’s code changes. |
| TypeScript and production build | PASS | `tsc --noEmit` and `npm run build` completed successfully. Build database preflight used its local-skip path. |
| Automated local tests | PASS | Learning 71/71, auth 10/10, XP 7/7. These are unit/mocked tests. |
| Lint | PASS WITH WARNINGS | Zero errors; three existing warnings are listed below. |
| Student AI safety gate | PASS (code) | Gemini is default-off app-wide; student Gemini is denied regardless of the admin Gemini flag. OpenAI student use needs a separate policy flag and the existing adult, staging, account, and spending gates. |
| Student AI hosted tests | NOT TESTED | Preview requires Vercel SSO; no authenticated test account was used. No live AI request was sent. |
| Free Launch | PARTIAL | Duration/scheduling validation is covered by local tests. The reported staging migration and hosted admin/student flows were not read back from Supabase or tested in this session. |
| Razorpay | NOT TESTED | Checkout code is staging/test-only and guarded by explicit flags and an account allowlist. Environment state was not accessible; no payment was made. |
| Staging backup/recovery | FAIL for recovery readiness | Exports are nonempty, but are old, have irregular migration-history contents, and have not been restored in isolation. |
| Latest Vercel deployment | NOT VERIFIED | The deployment dashboard and its commit/status were not accessible through the available authenticated tools. |
| Production database/infrastructure | NOT TESTED | No Production database, settings, secrets, or deployment configuration were read or changed. |
| Overall release | **NOT READY** | Hosted account tests, current staging state, a restorable backup, and Production readiness evidence remain outstanding. |

## What changed in this audit

The AI gateway now fails closed before database or provider access unless the selected provider is approved for that kind of request. Gemini calls require `LOCKDIN_GEMINI_APP_USE_APPROVED=true` for non-student internal use; student Gemini remains blocked even if that flag is set. OpenAI student traffic requires `LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED=true` and still passes through the existing eligibility, Preview/staging, test-user, usage, and spending checks. Approved-source mode now requires its own approval flag and is restricted to the staging Preview.

No database migration, environment setting, payment, or provider request was changed or executed.

## Build and automated checks

| Check | Result |
|---|---|
| `npm run test:learning` | PASS — 71 tests, 0 failures; includes mocked provider, AI policy, Free Launch, semester, and source-grounding cases. |
| `npm run test:auth` | PASS — 10 tests, 0 failures. |
| `npm run test:xp` | PASS — 7 tests, 0 failures. |
| `node .\node_modules\typescript\bin\tsc --noEmit --pretty false` | PASS — no diagnostics. |
| `npm run lint` | PASS — 0 errors, 3 warnings: anonymous default export in `postcss.config.mjs`; unused `citations` in `src/lib/rag/knowledge-base.ts`; unused `teacherFile` in `tests/learning/live.mjs`. |
| `npm run build` | PASS — Next.js 16.4.5 compiled, TypeScript completed, and all 110 static pages generated. The local build did not contact Supabase. |
| `npm run test:auth:integration` | BLOCKED — the local browser harness produced no result and its server/browser processes disappeared; it was stopped. Do not interpret this as an application failure. |
| RLS/database integration tests | NOT RUN — no local Supabase CLI/database connection was available. |
| Worker document-processing tests | NOT RUN — `.venv-worker` is absent. |
| Full Playwright student/admin E2E | NOT RUN — no authenticated hosted accounts were available; the local auth harness did not complete. |

## Deployment and hosted access

At audit start, the branch was `antigravity/final-launch`; its upstream ref and `origin/antigravity/final-launch` matched `49506bd10dad9158a956cdec18effa12637799d8`. GitHub connectivity was available for that read-only ref check.

The last Preview host observed in the authenticated Chrome session was `https://lockdin-7joei28uk-hukum-sarkars-projects.vercel.app/`. This is an observed URL, **not verified as the latest deployment**. Unauthenticated requests to the Preview redirected to Vercel SSO. The available session did not expose Vercel deployment details, so its exact commit, Preview/Production environment, Ready status, alias, and current accessibility remain unverified. The earlier user-provided URL `https://lockdin-e3s2qf0id-hukum-sarkars-projects.vercel.app/` was not confirmed as current either.

No Preview student/admin flow, performance measurement, or hosted route test is claimed as passed.

## Free Launch

### Code review

- Admin controls are exposed through `/admin/settings` and `/api/admin/free-launch`.
- The route requires `adminContext`; writes call the service-role-only `free_launch_save` or `free_launch_end` RPCs. The SQL revokes function execution from `PUBLIC`, `anon`, and `authenticated`, then grants it to `service_role`.
- The migration adds `membership_campaign.duration_days`, backfills that campaign field from its existing dates, and defines save/end RPCs that add audit rows. It does not alter student profiles, Premium memberships, purchases, payment transactions, subjects, learning progress, or community records.
- Free Launch does not itself reserve or capture a paid order. The student membership route rejects quote/reserve/resume while the account is on campaign access. A separate, explicit checkout flow is still required for any paid membership.
- The user previously reported applying migration `20261120120000_free_launch_management`; this audit could not query staging to confirm the ledger, RLS, campaign row, or audit history.

### Tests and gaps

Local tests cover 7/14/30/60-day presets, custom bounded durations, start-date anchoring, scheduled/active/expired/disabled status, and invalid activation inputs. They do not prove hosted extension/shortening, early termination, audit persistence, membership resolution for approved and pending accounts, or current checkout flags. No campaign was activated.

## AI eligibility and provider policy

### Recommendation

Use an **adult-only initial AI pilot**: an approved student can use student AI only after a documented, privacy-preserving adult eligibility check; under-18 and unknown/unverified accounts remain blocked. An adult timestamp is an administrator action record, not proof by itself. Do not collect a full date of birth or identity documents unless a reviewed age-assurance process establishes a strict need.

OpenAI’s current API guidance calls for additional safeguards when serving minors, including age-appropriate disclosures, content filters, monitoring/reporting, escalation, and age assurance where appropriate. Its Services Agreement requires parent/guardian consent before minors use the services. OpenAI says personal data from children under 13 or the applicable digital-consent age must not be processed without Zero Data Retention first. These obligations apply in addition to local privacy law. See [OpenAI under-18 API guidance](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance), [OpenAI Services Agreement](https://openai.com/policies/services-agreement/), and [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data).

Google’s current Gemini API terms (effective 23 March 2026) require the API user to be 18+ and prohibit use as part of an API client likely to be accessed by under-18s; they also describe the API as for professional/business, not consumer use. A per-student age gate does not resolve that app-level restriction for a student-facing service. Keep all Gemini application calls disabled until Google gives written clarification. See [Gemini API Additional Terms](https://ai.google.dev/gemini-api/terms).

For India, the government’s commencement notification phases the DPDP Act’s main child-protection provisions in after 18 months from 13 November 2025 (13 May 2027). Provider terms apply independently, and other applicable laws may apply earlier; get Indian privacy counsel to review the launch and consent flow. See the [MeitY commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) and [MeitY DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf).

If LOCKD.IN later supports minors through OpenAI, require a documented guardian-consent workflow and all safeguards required by law/provider policy before enabling it. A student who cannot satisfy the applicable age/consent checks stays blocked. No guardian-consent workflow currently exists.

### Prepared migration review

`supabase/migrations/20261121120000_ai_adult_eligibility.sql` is present locally and was not applied in this audit. It adds nullable `profiles.ai_age_verified_at` (existing profiles remain `NULL`), defines `admin_set_ai_adult_access`, and writes verification/revocation events to `ai_gateway_audit`.

The function is `SECURITY INVOKER`, has an empty `search_path`, and is executable only by `service_role`; it does not change RLS. The server API uses `adminContext` before invoking it. The database function checks that the target is an approved student when setting the timestamp, and clears the timestamp on revocation. The timestamp means only “admin recorded this status”; it does not verify age or guardian consent. Keep it unapplied until the eligibility policy, age-assurance method, audit identity, and revocation process are approved and the migration is revised to represent what was actually verified.

## AI feature inventory

Source presence below is not a claim of hosted/live operation. Student generation is currently fail-closed by the gateway policy added in this audit.

| Feature | Frontend/backend/provider | Current evidence | Status |
|---|---|---|---|
| Study Companion + selected-PDF RAG | Student Study Companion UI; `/api/study-companion/chat`, `/studio`, `/guide`, `/packs`; source retrieval in `src/lib/learning/ai.ts` and source helpers. The code selects authorized passages, supplies source labels, and checks generated citation labels against retrieved passages. | Mocked grounding/citation and study-intent tests pass. Worker OCR/PDF processing suite and hosted PDF test were not run. | IMPLEMENTED; LIVE USE BLOCKED; hosted RAG NOT TESTED. |
| Flashcards | Study Studio tool schema and `/api/study-companion/studio`; retrieved source passages feed generation. | Included in mocked learning/studio tests; no provider request. | IMPLEMENTED; LIVE USE BLOCKED. |
| Study Guides | Study Companion guide UI and `/api/study-companion/guide`, using the common learning gateway and source retrieval. | Source/grounding unit coverage; no hosted test. | IMPLEMENTED; LIVE USE BLOCKED. |
| Revision Notes | Study Studio revision schema/action and common `/studio` backend. | Mocked schemas/grounding coverage; no hosted test. | IMPLEMENTED; LIVE USE BLOCKED. |
| Practice Questions | Study Studio and `/studio`; `src/lib/learning/question-generation.ts` validates bounded questions and source evidence. | Mocked generation/grounding tests; no hosted test. | IMPLEMENTED; LIVE USE BLOCKED. |
| Quiz Arena | Student Quiz Arena UI/API (`/api/student/quiz-arena`) uses shared question-generation and gateway code. | Academic/schema tests pass; no authenticated hosted quiz test. | IMPLEMENTED; LIVE USE BLOCKED. |
| Last-Night Rescue Kit grading | Rescue UI/API and `src/lib/rescue/evaluation.ts`; grading is checked against a server-side rubric and bounded marks. | Mocked academic/rubric tests pass; no hosted attempt was graded. | IMPLEMENTED; LIVE USE BLOCKED. |
| Doubt Drop AI assistance | Doubt Drop remains community Q&A (`/api/student/doubts`); no AI assist path was found. | No AI integration test applies. | COMMUNITY Q&A IMPLEMENTED; OPTIONAL AI ASSIST NOT IMPLEMENTED. |
| Admin AI Control Center | `/admin/ai-management` and `/api/admin/ai-management`; admin-only usage, configuration, and evaluation surfaces exist. | Admin-auth and usage helper tests exist; hosted control center, current DB settings, and provider dispatch were not tested. | IMPLEMENTED; HOSTED/CONFIGURATION NOT VERIFIED. |

### Provider, models, spending, and privacy

- Source default: `LOCKDIN_AI_PROVIDER` selects the provider; absent configuration defaults to Gemini. Source fallback model is `gemini-3.8-flash`, with a separately configured/allowlisted fallback. OpenAI source models are `gpt-6-luna` and `gpt-6.1-terra`. The actual Preview values and model availability were not inspected.
- `OPENAI_API_KEY` is a server secret used to authenticate API calls. `LOCKDIN_OPENAI_LIVE_APPROVED=true` is required by OpenAI provider status; it is constrained to the staging Preview/project. `LOCKDIN_OPENAI_ACADEMIC_RUN` must equal the fixed academic canary identifier for the one-request canary path. No values were printed or checked in Vercel.
- `MEMBERSHIP_AI_MODE=synthetic` constrains normal OpenAI calls to a staging Preview and staging project; `MEMBERSHIP_AI_STAGING_USERS` narrows those calls to listed student IDs. A student call also requires the adult eligibility read and the new `LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED=true` flag. `MEMBERSHIP_AI_MODE=approved-sources` now additionally requires `MEMBERSHIP_AI_PUBLIC_SOURCES_APPROVED=true`, a source allowlist, eligibility confirmation, and the exact staging Preview/project; it does not override the provider gate.
- `LOCKDIN_GEMINI_APP_USE_APPROVED` is a new default-off flag for non-student Gemini application calls pending written terms clarification. Even when set, the gateway denies student Gemini calls.
- OpenAI Responses API calls use `store:false`, `service_tier:default`, and zero SDK retries. This is not Zero Data Retention: OpenAI documents up to 30 days of abuse-monitoring retention by default, and ZDR requires approval/account configuration. Avoid personal student data in prompts until privacy and retention arrangements are approved.
- The gateway has database-backed reservation/settlement RPCs, per-task switches, model/output limits and budget controls. Current staging settings, quotas, rate-limit behavior, and audit rows were not queried. Do not treat presence of controls in code as proof they are configured.
- The only proposed paid academic canary is the fixed `luna-pdf` fixture, model `gpt-6-luna`, with a ₹0.08 ceiling. Automated tests verify its fixture and cap. It was **not sent**; explicit approval and an authorized adult/provider arrangement are still required.

## Razorpay and membership

The billing gateway source accepts only a `rzp_test_` key and only staging/local database targets. Checkout requires both `MEMBERSHIP_TEST_CHECKOUT=true` and `MEMBERSHIP_CHECKOUT_ENABLED=true`; staging additionally requires `MEMBERSHIP_TEST_CHECKOUT_USERS`. Free Launch/trial members cannot quote/reserve/resume paid subscription checkout. Production is not a supported billing target in this code path. Local tests verify these gates and that live-key/other-project configuration is rejected.

The Preview environment values, exact ₹129/₹594/₹948 plan rows, current allowlist, webhook deployment, and Premium entitlement after a simulated payment were not inspected. No transaction, webhook replay, or refund was performed. Keep both checkout flags unset and do not activate checkout until the owner separately authorizes the staging test.

## Website modules

The build contains student and admin routes for dashboard, Google sign-in, approval, semesters, subjects/chapters, Notes Vault, Study Companion, quiz/battle arenas, Rescue Kit, Doubt Drop/community, notifications, tasks, membership, and Free Launch. Local unit tests cover selected auth, semester assignment, learning, membership gate, and Free Launch rules. The protected Preview redirects unauthenticated requests to Vercel SSO; no approved/pending student or admin session was used here. Current subject assignments, material availability, progress preservation, RLS, Realtime, search, notifications, and mobile interaction therefore remain **NOT TESTED HOSTED**.

## Staging backup and recovery

Read-only validation was performed on the private folder `C:\Users\MAAZ RAFI\AppData\Local\LOCKD.IN Private Backups\staging-20261119-144419`; no row contents were printed.

| File | Nonempty/readable result | Assessment |
|---|---|---|
| `schema.sql` | 371,938 bytes; 88 `CREATE TABLE` statements. | Nonempty schema export; SQL restore not parsed/executed. |
| `data.sql` | 375,036 bytes; 123 `COPY` blocks and 1,037 rows. Metadata scan found `auth`, `storage`, `public`, and `lockdin_private` schema blocks, including `auth.users` and `storage.objects`; row data was not displayed. | Some Auth/Storage database rows and Storage object metadata are present in this particular file. This is not proof of a complete managed-service recovery. Storage object bytes are not in a database dump. Keep the file private because it includes Auth data. |
| `roles.sql` | 297 bytes; nonempty; three `ALTER ROLE` statements and no `CREATE ROLE` statements. | Not a demonstrated complete role/privilege recovery set. |
| `migration-history-schema.sql` | 1,116 bytes; one `supabase_migrations.schema_migrations` table definition. | Ledger schema present. |
| `migration-history-data.sql` | 341,386 bytes; 78 table definitions, 40 `INSERT` statements, one ledger-target insert, 39 other inserts, and only one 14-digit version token. | Mixed application DDL/data rather than a clean migration-history-only export; not sufficient to prove or reconstruct the complete applied ledger. |

These files are dated 19 November 2026, before the later Free Launch migration date. They predate subsequent staging state and are not a current rollback point. Circular foreign-key warnings remain unresolved: they may be safe if constraints are created/deferred after the data load, or may block ordered inserts; only an isolated restore can establish that. No rehearsal was completed because this environment has no Supabase CLI, `psql`, or `pg_restore`, and its Docker daemon was unavailable. No staging command was run.

Supabase’s documented CLI dump normally excludes managed `auth` and `storage` schemas; this specific `data.sql` nevertheless has blocks from those schemas, so its provenance/options need review. Supabase states that database backups contain Storage metadata, not the object files themselves. Auth provider configuration and external OAuth settings also need separate capture. See [Supabase CLI `db dump`](https://supabase.com/docs/reference/cli/supabase-db-dump) and [Supabase database backups](https://supabase.com/docs/guides/platform/backups).

**Recovery conclusion: NOT SUFFICIENTLY DEMONSTRATED.** Do not use these files as the sole recovery plan for a staging migration. A fresh staging-only export, complete ledger export, verified file hashes, and restore rehearsal into a disposable isolated PostgreSQL/Supabase environment are outstanding.

## Production infrastructure and release controls

No Production setting or database was accessed. These items remain unverified:

- Production/staging schema and migration-ledger comparison; no blind migration repair or push.
- Production environment-variable names/presence and scope, Google OAuth callback URLs, Vercel domains/HTTPS, deployment protection, and Preview/Production commit mapping.
- Supabase RLS/storage policies, backup/restore, student data retention, and resource object recovery.
- Learning worker runtime, schedules, Edge Functions, webhook delivery, job retry/monitoring, error alerts, rate limits, and rollback drill.
- Hosting plan/billing against the owner’s budget; no commercial account change or purchase was made.
- Before release: freeze a known-good commit, create verified backups, run staging-only migrations and end-to-end tests, promote only after explicit approval, and retain the previous Ready deployment/database recovery point for rollback. No Production promotion is authorized by this report.

## Exact owner actions

1. In Vercel, open **LOCKD.IN → Deployments**, select the newest `antigravity/final-launch` Preview, and verify its commit, status, URL, and SSO protection. Share only those non-secret details if this execution environment still cannot read them.
2. Use the existing private PowerShell session with Supabase CLI authenticated to `hlhjukqalaprooxxqqje` and Docker Desktop running. Create a fresh backup folder; export schema, data, roles, and `supabase_migrations` schema/data separately; check file sizes and hashes without printing row contents; then restore to a disposable local instance. Do not target `cbspfkhtjigovxjhfrst`. The current execution environment lacks the CLI/DB tools and active Docker daemon, so it cannot complete this step.
3. Confirm the staging Free Launch migration version, current campaign state, RPC grants, and audit rows through read-only SQL. Then use separate approved and pending staging accounts to test access, end/expiry, and the absence of automatic checkout.
4. Keep `20261121120000_ai_adult_eligibility.sql` unapplied. Have an authorized owner/privacy adviser approve an adult-only eligibility method and provider terms; revise the data model before recording any student as eligible. Do not set the Gemini or OpenAI student approval flags yet.
5. Keep Razorpay checkout disabled. When separately authorized, verify the staging Test Mode flags/allowlist and plan amounts, then run the bounded simulated payment tests. No real payment is needed.
6. Authorize the single ₹0.08 Luna PDF canary only after the provider/account/consent arrangements are confirmed; then run the one fixed test and review its result. Do not expand to student accounts or other paid AI tests before a separate approval.

## Next sequence

1. Verify Vercel Preview commit/status and run approved/pending/admin hosted checks.
2. Create and rehearse a current staging-only backup; read the staging ledger and Free Launch controls.
3. Finalize a privacy-preserving adult-only eligibility policy and written provider permission; keep all student AI off until then.
4. After separate approvals, run Razorpay Test Mode, the single capped AI canary, then controlled student/admin E2E and performance measurement.
5. Compare Production infrastructure and migration gaps read-only, prepare rollback evidence, and request a separate Production release decision.

**Release decision: NOT READY.** No student AI, payment, campaign activation, database migration, or Production change was performed in this audit.
