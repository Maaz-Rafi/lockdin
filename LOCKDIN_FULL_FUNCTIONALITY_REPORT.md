# LOCKD.IN Full Functionality Audit

**Date:** 24 November 2026
**Worktree / branch:** `C:\Users\MAAZ RAFI\Downloads\Study Builder\lockdin-antigravity` / `antigravity/final-launch`
**Reviewed HEAD:** `f37b429a4cac2e35499c7b3a38bce25135e0e9e5`
**Scope:** Local source trace, local automated tests and repairs. No Staging or Production database, settings, account, payment, AI provider, deployment, or Git remote was changed.

## How to read the status

- **PASS (local)** means the source/build or the named synthetic test passed. It does not claim hosted data or a signed-in hosted journey passed.
- **BLOCKED** means a required test dependency, authorized account, hosted access, worker, Realtime configuration, or content is unavailable. This is not a code failure.
- **FAIL** is reserved for a reproduced application defect. No further unrepaired defect was reproduced in this audit.

## Student route and workflow matrix

| Area / route | Action → API → data/service | Result and evidence | Remaining verification / dependency |
|---|---|---|---|
| Dashboard `/dashboard` | Catalog and dashboard view → `GET /api/student/learning?view=dashboard`, `/api/student/xp`, `/api/student/notifications`, `/api/student/tasks`; tables include published subjects/units/topics, progress, semesters, XP and inbox/task records. | **PASS (local build and anonymous guard)**. `studentContext()` requires approved sign-in and successful `membership_for_student`; dashboard APIs do not use browser-only fake data. | **BLOCKED:** no approved hosted test account or verified hosted catalog in this run. |
| Subjects and chapters `/subjects`, `/subjects/[slug]`, `/subjects/[slug]/chapters/[chapterId]` | Published catalog → `/api/student/learning`; progress save → `PATCH /api/student/progress/[topicId]` and `/api/student/chapter-progress/[chapterId]`; Supabase published subjects, units, topics and progress. | **PASS (local build/guard)**; semester/catalog validation tests pass within learning suite. | **BLOCKED:** signed-in catalog, existing content and progress-preservation check require test account and current database. |
| Notes Vault `/vault` | Catalog, resource list and selection → `/api/student/learning?view=vault`; resource manifest/pages/download via `/api/student/resources/[id]/manifest`, `/pages/[page]`, `/download`; private notes and personal sources via `/api/student/study-notes` and `/api/student/study-documents`. | **PASS (local build/guard)**; source ownership and search policy have unit coverage; private storage routes remain server-mediated. | **BLOCKED:** authenticated private-object and PDF/PPT rendering journey not exercised against a disposable database/content set. |
| PDF/PPT viewing and personal academic documents | Viewer uses resource/document manifest and page routes; personal upload/list/manage APIs use study-documents and notes. Stored source bytes remain private. | **PASS (code trace/build)**; unauthorized routes are guarded. | **BLOCKED:** upload, processing, open/download and ownership denial need authenticated fixture plus working local worker/storage. |
| Study Companion `/study-companion` | Search/history/studio and saved packs → `/api/study-companion/search`, `/chat`, `/history`, `/studio`, `/guide`, `/packs`; published indexed resources and owned notes/documents. | **PASS (local unit coverage for deterministic excerpts, selected-source citations and gates; anonymous E2E guards pass)**. AI generation stays policy-gated; search is explicitly non-generative. | **BLOCKED:** authenticated source access needs database fixture. Paid AI is intentionally not tested or enabled. |
| Progress, profile, settings `/profile`, `/settings` | Profile update → `/api/student/profile`; XP summary → `/api/student/xp`; learning progress routes above. | **PASS (local route build and XP browser test)**. | **BLOCKED:** no approved account used for persistent profile/progress changes. |
| Exam calendar and countdown (dashboard) | `ExamCountdown` reads `GET /api/exams/featured`, polls every 60 seconds and subscribes to Supabase Realtime `exam_events`; admin manages events at `/admin/exams`. | **PASS (build/source trace)**; UI has loading, unavailable and no-event countdown states. | **BLOCKED:** Realtime delivery, time-zone boundary and behavior with current hosted events not tested. |
| Tasks | Student create/edit/complete/reorder/delete/restore actions → `GET/POST /api/student/tasks` → `change_student_task` RPC scoped to `profile.id`, `student_tasks`. | **PASS (build/source trace)**; API validates action, owner comes from authenticated context. | **BLOCKED:** authenticated persistence and cross-account isolation integration not run. |
| Notifications and announcements | Inbox list/read/dismiss → `/api/student/notifications` and `app_inbox`/`app_inbox_mark`; announcements → `student_announcements`; community events also mark inbox items. | **PASS (build/source trace)**. | **BLOCKED:** live Realtime delivery and persisted inbox workflows not tested. |
| Community channels, replies, reactions and media `/community` | Workspace actions → `/api/student/community`, moderation/media routes, `hub_access` RPC; channel/message/reaction/membership/restriction/media tables. Mutations check origin and posting/access policy. | **PASS (route guard and source trace)**; the existing integration harness includes synthetic community coverage. | **BLOCKED:** did not run integration harness because its private credentials/content profile is absent and it targets the separate `chapter-supabase` stack. No such stack was changed. |
| Study Rooms and shared timer (Community workspace) | Room create/join/invite/leave and timer actions go through community API/RPCs; membership is checked with `hub_access`; Realtime client synchronizes room state. | **PASS (source/build trace)**. | **BLOCKED:** two-account Realtime synchronization not exercised; requires isolated Supabase Auth/Realtime fixture and two dedicated accounts. |
| Battle Arena `/arena`, `/arena/create`, `/arena/join`, `/arena/[roomId]`, `/results` | List/state/actions → `/api/student/battles`; RPCs `battle_list`, `battle_action`, `battle_open_room`, `battle_request_seat`, `battle_prepare`, `battle_finish_preparation`; `ranked_battles`, question rows/bank, published evidence. `studentContext` and Premium checks remain server-side. | **PASS (route guards/build/source trace)**; current automated suite tests anonymous guards only. | **BLOCKED:** two-player synchronization, timers, invite/join, answer scoring and XP integration require authenticated isolated database fixture; no AI question generation was called. |
| Quiz Arena `/quiz` | `/api/student/quiz-arena`; server scoring and `score_quiz_arena` RPC; XP updates use database-backed student XP. | **PASS (XP browser test with synthetic catalog fixture; route guard)**. | **BLOCKED:** real authenticated persistence and cross-account access not exercised. |
| Leaderboard / XP `/leaderboard`, dashboard and navbar | `/api/student/xp` reads student XP and leaderboard; XP changes are persisted by quiz/battle server paths. | **PASS (XP unit 7/7 and browser integration)**, including totals across profile, navbar and dashboard in the synthetic browser fixture. | **BLOCKED:** hosted ranking population and authorized student view not tested. |
| Subscription/access `/premium`, `/my-subscription`, `/subscription-required` | `/api/student/membership`, `/state`, `/entitlement`; protected APIs call `membership_for_student`. Payment processor callbacks are separate. | **PASS (guard/build trace)**; fail-closed membership RPC behavior retained. | **BLOCKED:** current hosted RPC/config and payment entitlement were not rechecked; no checkout performed. |

### Read-only Preview gate check

Vercel's Preview environment-variable inventory was queried without decrypting or printing values. It contains the Test Mode selector, allowlist and Razorpay credentials, but **does not contain `MEMBERSHIP_CHECKOUT_ENABLED`**; the server checkout gate requires that flag to be exactly `true`, so checkout remains disabled. The inventory also lacks `LOCKDIN_OPENAI_ACADEMIC_RUN`, `LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED`, and `LOCKDIN_GEMINI_APP_USE_APPROVED`. Consequently the configured provider keys do not by themselves activate student generation. No environment setting was changed and no payment or provider request was made.
| Rescue Kit `/rescue-kit`, `/rescue-kit/attempt/[id]` | `/api/student/rescue` plus admin route; `rescue_*` tables/RPCs and private media/storage; API scopes attempts to current student and requires enabled/published content. | **PASS (implementation and unit assertions)**; clearer schedule/empty/error states, server time, authoritative attempt revisions and recoverable evaluation errors. | **BLOCKED:** full synthetic end-to-end test needs missing private local Supabase harness; hosted content/window was not changed. See [Rescue repair report](LOCKDIN_RESCUE_KIT_REPAIR_REPORT.md). |

## Admin route and workflow matrix

All admin APIs inspected use `adminContext()` or `getAdminAccess()` before returning data or performing mutations. Mutating learning APIs also validate same-origin requests. These checks were not relaxed.

| Admin route / workflow | API and data dependencies | Result and remaining verification |
|---|---|---|
| `/admin`, overview | `/api/admin/overview`; profiles, learning catalog, memberships, question/battle, feedback and community aggregates. | **PASS (local overview tests included in learning suite)**; current hosted admin overview is **BLOCKED** pending an authorized admin account and current schema. |
| `/admin/users`, student approval/suspension | `/api/admin/users`, `/api/admin/users/[id]`; profiles and approval audit. | **PASS (auth integration tests)** for synthetic admin/student access rules; actual hosted approval actions **NOT TESTED**. |
| `/admin/subjects`, `/admin/content`, `/admin/semesters` | `/api/admin/learning`, `/api/admin/learning/[entity]`, `/api/admin/semesters`; subjects, units, topics, semester links and `learning_audit_logs`. | **PASS (learning/semester validator tests and build)**; no hosted content was changed. Admin CRUD against current Preview is **BLOCKED**. |
| `/admin/resources` and document processing | `/api/admin/resources/materials`, `/index`, per-resource actions/pages; private `learning-originals` storage, `resource_versions`, `resource_jobs`, `worker_heartbeats`; internal worker-job endpoints. | **PASS (code/build trace)**. Worker suite **BLOCKED**: `.venv-worker`/`worker/requirements.txt` environment is not installed (`worker:doctor` and `test:worker` report this prerequisite). Upload/index/preview requires an isolated storage+worker fixture. |
| `/admin/exams` | Exam event management API and `exam_events`. | **PASS (build/source trace)**; persistence not integration-tested. |
| `/admin/content`, announcements and notifications | `/api/admin/notifications`; admin announcement/notification records, student `app_inbox`. | **PASS (build/source trace)**; no hosted send or student delivery was performed. |
| `/admin/community` moderation | `/api/admin/community`; hub spaces, messages, restrictions, reports and moderation records. | **PASS (authorization trace)**; moderation mutations not run without isolated fixture. |
| `/admin/questions`, Battle review | `/api/admin/battle-questions`; `battle_bank`, reports and reviewed state. | **PASS (build/source trace)**; actual review/publish against populated fixture not run. |
| `/admin/rescue-kit` | `/api/admin/rescue`, `/preview`; Rescue settings, subject/content and versioned papers. | **PASS (local validation/build)**; Overview only says **Open** when the global schedule and at least one enabled, published subject window are active; otherwise it identifies missing eligible content. Hosted configuration intentionally unchanged; local full integration blocked as above. |
| `/admin/ai-management`, `/admin/study-companion` | `/api/admin/ai-management`, `/evaluate`; AI policy, usage/reservation and audit data. | **PASS (policy unit tests/build)**; no provider calls; settings remain gated and hosted values not checked. |
| `/admin/audit-logs` | `/api/admin/audit-logs`; `learning_audit_logs` and related audited actions. | **PASS (normalizer tests/build)**; hosted audit history not inspected. |
| Other admin pages (memberships, syllabus, toppers, feedback, doubts, prompts, settings) | Membership, syllabus document, topper advice, feedback, community/doubt, prompt and settings APIs. | **PASS (routes build and admin guard)**; persisted workflows require current schema/data and an authorized admin integration fixture, so **BLOCKED** here. |

## Test evidence

| Check | Result |
|---|---|
| `npm run test:auth` | **PASS — 10 tests** |
| `npm run test:auth:integration` | **PASS — synthetic in-memory Supabase**; login, approved/pending/suspended access, identity/settings, account isolation, API guards, callback safety, logout and throttling. |
| `npm run test:xp` | **PASS — 7 tests** |
| `npm run test:xp:browser` | **PASS — synthetic catalog/browser fixture**, cross-context XP and profile/navbar/dashboard totals. |
| `npm run test:learning` | **PASS — 81 tests, 0 failures** |
| Study Companion source search unit tests | **PASS** within learning suite; tests selected sources, real citations, empty/index states and non-generative results. |
| Rescue Kit full integration | **BLOCKED** — missing private local Supabase profile; no test data was created. |
| Battle Arena integration | **BLOCKED** — no isolated two-account database/Realtime fixture; anonymous route guard only. |
| Community/Study Rooms integration | **BLOCKED** — profile required to launch current integration suite is absent; existing harness targets separate local `chapter-supabase`, which was left untouched. |
| `npm run test:workspace` | **PASS — synthetic layout/browser fixture**, desktop/mobile sizes, source selection, panels, keyboard/pointer resizing and storage failure cases. |
| Playwright E2E | **PASS — 26 tests**, desktop and mobile; public landing, login layouts, protected student/admin routes and API guards. Local E2E uses an in-memory fixture, not hosted Supabase. |
| `npx tsc --noEmit` | **PASS — exit 0** |
| `npm run lint` | **PASS — exit 0, 0 errors, 3 warnings** in `postcss.config.mjs`, `src/lib/rag/knowledge-base.ts`, `tests/learning/live.mjs`. |
| `npm run build` | **PASS — exit 0**, Next.js 16.4.5; compiled, TypeScript completed, 111 static pages generated. |
| `npm run security:approvals` | **PASS** — no approval secret in client assets, logs, or Git worktree scan; `.env.local` ignored and untracked. Output contained counts only. |
| `npm run worker:doctor` / `npm run test:worker` | **BLOCKED** — required `.venv-worker` and `worker/requirements.txt` installation is absent. No install/start was attempted. |
| `git diff --check` | **PASS** — whitespace check exit 0; Git emitted only the existing LF-to-CRLF notice for Rescue layout. |

## Verified repairs and change boundaries

- Rescue Kit changes and evidence are described in [LOCKDIN_RESCUE_KIT_REPAIR_REPORT.md](LOCKDIN_RESCUE_KIT_REPAIR_REPORT.md). Existing auth, approval, Premium, ownership and provider gates remain enforced.
- Study Companion source-search changes and evidence are described in [LOCKDIN_STUDY_COMPANION_REPAIR_REPORT.md](LOCKDIN_STUDY_COMPANION_REPAIR_REPORT.md). Generation remains gated and non-generative search is not represented as an AI answer.
- Test harness repairs use only synthetic local fixtures. The Playwright server uses an in-memory Supabase implementation; XP and workspace browser suites use synthetic subject/catalog data. These do not populate the live catalog.
- The Rescue, Community/Rooms and Battle two-account journeys remain unverified end-to-end. Do not describe those workflows as live or fully tested.
- The existing worktree had owner-created changes and untracked reports before this task. No staging, commit, reset, cleanup, push, merge or deployment was performed.

## Highest-priority remaining blockers

1. Provide an isolated disposable Supabase Auth/Database/Storage/Realtime fixture and dedicated synthetic accounts so Rescue, Community/Rooms, Battles, private documents and admin CRUD integration suites can run without touching `chapter-supabase`, Staging or Production.
2. Install the managed worker dependencies only in the isolated test environment, then verify PDF/PPT processing and private document jobs.
3. Use approved dedicated Preview student/admin accounts to verify hosted catalog, access, content, calendar, community, rooms and role boundaries. No hosted check was performed here.
4. Recheck Preview migration/schema compatibility, including the known AI eligibility schema gap, without applying migrations.
5. Keep student AI generation and checkout disabled until their separate approval, configuration and end-to-end checks are complete.

**Release status: BLOCKED for complete student/admin launch verification.** Local source/build/security checks pass, but authenticated database-backed workflows, external services, worker processing and hosted student/admin experience remain unverified. No deployment or hosted write was made.
