# Managed learning: owner setup and operating guide

## What is live, and why some pages start empty

The app now reads the curriculum, resources, official syllabus, subscriptions, personal
progress, and exam countdown from Supabase. Existing Google login and admin password
configuration are unchanged. Verified Google sign-in activates free access. Premium access uses a separate subscription grant.

The five existing subject names were retained. Existing sample chapters, topics, and
resource descriptions were imported as **drafts**, without invented files or distribution
approval. Cultural Anthropology does not get invented chapters or examination coverage.
Publish your reviewed content through the admin panel to make it visible to students.

There were no uploaded academic files in the project before this change. Removing Offline
Packs did not delete PDFs or other original materials. Its old URL redirects to the Vault.

## First publishing workflow

1. Sign in at `/admin-login` using your existing admin password or permitted Google account.
2. Open **Subjects & Chapters**. Review the subject, add/rename chapters, set their display
   order, then use **Publish** or **Republish**.
3. Open **Notes & Materials** and choose **Add Chapter Materials**. Select a subject and
   chapter. Add one or more files in any of the four categories.
4. Confirm permission for each file you intend to publish. Enter the source name for
   Professor’s Notes and confirm original download permission separately if granted.
5. Choose **Save & Publish** to queue files for publication after processing, or
   **Save as Draft** to queue private previews for review. Retry any failed file in the form.
   The manager shows file processing, publication, and replacement status.

Approved students can preview published Professor’s Notes. Downloads require a separate
permission record for the specific file version. Brief AI Notes, Premium Handwritten Notes,
and Short Written Notes are view-only for active subscribers. Existing materials keep
their previous access until reviewed and classified in the manager.

External study links are references to third-party sites, whose own controls apply. They
cannot be used for the Premium category and are not automatically fetched or AI-indexed.

### Syllabus

Use **Exam Syllabus** to create a draft for a subject and mid-semester or end-semester exam.
Open Topics & coverage to select existing topics or **Whole chapter** for chapters
without published topics. Set inclusion, instructions, and order there. Add overall
revision instructions in Edit.
Preview before using **Publish reviewed syllabus**.

To change a published syllabus, choose **Create draft revision**. Publishing the reviewed
revision archives the previous published revision for that subject/exam; it does not erase
history or change students' personal completion checkboxes. There is no assumed official
coverage until you publish it.

### Student access and subscriptions

Verified Google users can open the free study materials as soon as they sign in. Use
**Student Access** to suspend or restore a student. In Subscription access, choose the
student, set start and expiry times in **Asia/Kolkata**, and grant or renew access.
Revoking a grant removes access to premium material and Study Companion. Suspension
blocks all student access, including for subscribers.

To test paid features with your Google account, sign in as a student and grant a subscription
to that student profile.

### Exam countdown

Use **Exam Calendar** to create/edit dates, activate and publish an event, then click
**Use as countdown**. Only one published active event is featured at a time. The homepage
and dashboard share that selection. They refresh on database notifications, window focus,
and a 15-second fallback refresh; no redeployment is needed for content changes.

The initial featured event is **Semester 1 End-Semester Examination, 7 December 2026**,
with no official start time entered. Leave time blank until known. Date-only events count
Kolkata calendar days and show Starts today/Started rather than inventing an hourly deadline.

## Private Study Companion sources

Under **Add source**, students can type notes or upload PDF, PPT, PPTX, DOCX, TXT, JPG, and PNG.
Files are limited to 20 MB each and 100 MB per account. TXT files use UTF-8. The app accepts
an upload for processing within 10 minutes of issuing its object-scoped Supabase ticket.
Queued files wait for the worker. Once ready, the owner can preview, select, or delete them.
A file can be ready to preview while having no readable index. The next worker run cleans up
expired upload reservations and checks deleted files for leftover uploads.

Open **Chat history** in Sources to reopen a saved conversation. A response that used a
deleted, replaced, or revoked source is shown as unavailable.

## Local document worker

The supported upload bounds are 50 MB and 300 pages. You may lower them with server-only
`LEARNING_MAX_UPLOAD_MB` (1–50) and `LEARNING_MAX_PAGES` (1–300) in Vercel and `.env.local`.
Invalid settings use the defaults. Redeploy/restart after changing server configuration;
existing prepared previews remain available. The Resource Manager shows the current limits.

The worker makes outbound requests only. No tunnel, public local port, Supabase service key,
or separate hosting subscription is required on the worker. Originals remain private in
Supabase. Prepared previews remain available while your computer is off; new uploads wait.

This computer has LibreOffice, Tesseract OCR, and the isolated `.venv-worker` dependencies
installed. Scoped credentials were generated privately in `.env.worker.local`; the app
stores only the corresponding token hash in its server configuration. Do not paste either
credential into chat, source files, or GitHub.

From the project folder:

```powershell
npm run worker:doctor
npm run worker:start
```

Keep the worker running while new files process. Ctrl+C stops a foreground worker. Closing
the window or restarting the computer stops it; it is not installed as a Windows service.
The admin Resource Manager displays its heartbeat and processing status.

### Installing on another Windows computer

Install Python 3.11+, LibreOffice, and Tesseract (the recognised UB Mannheim Windows build),
then create the local virtual environment:

```powershell
python -m venv .venv-worker
.venv-worker\Scripts\python.exe -m pip install -r worker/requirements.txt
node scripts/setup-learning-worker.mjs
npm run worker:doctor
```

Configure the generated `LEARNING_WORKER_TOKEN_HASH` privately in Vercel's Production
environment and redeploy after credential setup/rotation. The existing secure
`scripts/configure-vercel-env.mjs` helper sends values through stdin without printing them.
For a second computer, provision its worker credential deliberately rather than overwriting
the existing production worker's configuration accidentally.

Optional local settings in `.env.worker.local` are `SOFFICE_PATH` and `TESSERACT_PATH` if
the programs are installed elsewhere. `WORKER_APP_URL` normally points to
`https://lockdin-iota.vercel.app`; local testing may use `http://localhost:3001`.

### Processing and recovery

- Document categories accept PDF, PPT, and PPTX. Handwritten notes accept PDF, JPEG,
  and PNG. The defaults are 50 MB and 300 pages. PowerPoint animations and media are not
  interactive in generated slide previews, and missing fonts can affect conversion fidelity.
- Preview images are bounded to approximately 2000px on the long edge. Use zoom/fullscreen
  for reading. Premium images receive a subtle subscriber-specific watermark at delivery.
- Native PDF/slide text is indexed by page. Scans use OCR. Handwriting and poor scans may
  require review; OCR warnings appear in the Resource Manager. Never interpret an index
  warning as proof that the document was completely understood.
- If the worker is offline, start it. For failed/expired processing, fix the prerequisite or
  file and use Retry processing. Reprocess original regenerates previews/index from the
  stored file, for example after installing OCR.
- To update an existing Windows worker, stop the old process with Ctrl+C and run these
  commands from the updated project folder:

  ```powershell
  .\.venv-worker\Scripts\python.exe -m pip install -r worker/requirements.txt
  npm run worker:doctor
  npm run worker:start
  ```

  Private uploads wait for the updated worker. Its existing URL and credential continue to apply.
- Replacing a file preserves the resource ID. Existing previews stay active until the new
  version has uploaded, rendered, and indexed successfully. An incomplete or failed
  replacement cannot silently replace the working version.
- Archive is the default removal action. Only confirmed, unreferenced drafts without stored
  resource files can be permanently removed through these forms. Originals/version history
  are not deleted when content is archived.

## Gemini configuration: required before real AI generation

There is currently **no real Gemini API key configured**. The app deliberately does not
substitute sample answers or pretend a model call worked. An entitled student receives a
clear configuration/unavailable error until this is completed.

1. Create a Gemini API key privately in [Google AI Studio](https://aistudio.google.com/apikey).
   Follow [Google's key setup and restriction instructions](https://ai.google.dev/gemini-api/docs/api-key).
2. Add `GEMINI_API_KEY` as a server-only Production variable in
   [Vercel project settings](https://vercel.com/hukum-sarkars-projects/lockdin/settings/environment-variables).
   Do **not** prefix it with `NEXT_PUBLIC_`.
3. Set `GEMINI_MODEL` to a supported model available to that Google project. The current
   default is `gemini-3.8-flash`, based on Google's current documentation. Existing explicit
   model overrides are preserved; review [model lifecycle information](https://ai.google.dev/gemini-api/docs/deprecations)
   before using an older override.
4. Redeploy once after changing environment configuration. For localhost, put the same
   settings privately in `.env.local` and restart its server.
5. Approve and subscribe your student account, publish and process an AI-enabled resource,
   then test a real grounded question and Studio tool. Model quotas/billing are controlled
   by your Google project; no successful live-model verification is claimed without a key.

Study packs use the standard Gemini 3.8 Flash and Gemini 3.5 Flash-Lite text models.
Set the server-only production variable `STUDY_FREE_TIER_CONFIRMED=1` after verifying
that the configured key belongs to a Google AI Studio project without an attached
billing account. Recheck this setting when rotating the key. If free quota is exhausted,
students can resume their saved packs once quota is available.

## Security and implementation notes

- Every student resource page request independently checks current approval, publication,
  distribution permission, preview policy, and entitlement. Revocation applies on the next
  request. The professor download route also checks the active version’s download
  permission. Raw extracted text stays private.
- Metadata and files are separate. Private tables and Storage buckets have explicit client
  denial policies; only checked server operations use the privileged client. Admin writes
  require the existing owner/password authorization plus same-origin mutation checks.
- Worker access uses a separate hashed credential, leased jobs, version-scoped upload
  tickets, and validated completion manifests. Failed workers cannot activate partial output.
- AI source IDs are checked against current authorised resources. Retrieval uses versioned
  database chunks and server-owned conversation context. Responses are bounded and checked
  against long verbatim source reproduction. Personal notes remain account-private.
- Premium materials have no original-file download, print, or export controls. Protected
  artifacts have no copy/export action. Browser-visible content can still be captured.
- Protected responses are private/no-store. Logs and errors are sanitised. The secret audit
  includes the worker secret/hash, service key, admin session material, and Gemini key.
- Supabase's advisor reports no new schema/RLS findings. Its pre-existing warning about
  [leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)
  was left unchanged to preserve the existing authentication setup.

### Migrations

The applied auth migration remains intact. Active learning migrations are:

- `managed_learning`: academic catalog, versions/previews, entitlements, syllabus, progress,
  exam calendar, jobs, private chunks/conversations, audit/rate-limit tables, and private buckets.
- `learning_seed`: existing subject names, draft sample metadata, and the requested exam date.
- `personal_ai_sources`: private student notes and calendar change notifications.
- `explicit_private_denial`: explicit client denial for private tables and learning files.
- `chapter_materials`: category and format rules, version permissions, upload queueing,
  deferred publication, and whole-chapter syllabus selection.

The unexecuted prototypes and old synthetic seed are retained in `supabase/legacy-prototypes`.
Do not apply them to the hosted project. New migration filenames match the hosted migration
history. No reset, profile deletion, or destructive replacement of hosted application tables
was used.

## Verification and developer commands

```powershell
npm run test:learning
npm run test:worker
npm run test:auth
npm run test:xp
npm run test:workspace
npm run test:auth:integration
npx tsc --noEmit
npm run build
npm run security:approvals -- --all-private
```

An isolated PostgreSQL container tested fresh migrations and RLS. The hosted auth-only
upgrade preserved the two original profiles. Real pipeline tests used self-generated PDFs,
PowerPoint and scans plus labelled temporary accounts, then removed those accounts, files,
previews, curriculum, and grants and restored the featured event. Test audit records remain
as an administrative trail.

Live verification scripts are under `tests/learning`. `prepare-live.mjs` creates temporary
accounts without sending email. Their synthetic Google identity fixture must be initialised
through a trusted SQL test session before `live.mjs`; use only the generated test identities,
never real users. `edge-live.mjs` covers replacement/retry, revisions, subscription UI, and
fullscreen. `cleanup-live.mjs` verifies ownership before removing only that run's records.
Auth/XP/workspace regressions use a local fixture and never change hosted accounts.

AI generation contracts used an explicit, test-only model fixture. It is injected only into
the spawned test process; no production test bypass or synthetic-answer fallback exists.

## Future payment integration

Choose a payment provider, then add real checkout and signed, replay-safe webhook handling.
Map verified provider events to entitlement start/expiry/revocation, store provider event IDs
for idempotency, and handle cancellation, renewal, refunds, disputes, and webhook retries.
Never activate subscriptions from a browser success page or client-supplied payment claims.
Until that is implemented, access is granted explicitly by administrators.
