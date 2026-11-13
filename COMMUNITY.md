# Community operations

## Launch settings

Community and Study Room creation require an active subscription grant by default. Students also need verified Google sign-in and an active profile. Update access, room creation, posting limits, and media settings in **Admin Control Center → Community Management → Access and media**. Community adds nine seeded channels. Announcements starts with staff posting only. Student presence starts hidden.

Use **Channels** to organise the channel list, publish announcements, and manage pins. Archive channels with history. Use **Moderators and restrictions** to assign eligible students as moderators, mute posting temporarily, or restrict Community access. Moderators open **Community → Moderation** and see the reports and their associated rooms. A private room report exposes the reported item and basic room details. The audit tab records report views and moderation actions.

Private room invitations expire after 24 hours. Rotating a link invalidates its predecessor. Owners can remove members, transfer ownership, or archive their room. Membership and capacity are checked together when someone joins.

## Install and run media processing on Windows

From the project folder, use the existing Python virtual environment for the document worker. If it needs setup, follow the [document worker setup](./docs/managed-learning.md) to create `.venv-worker` and install `worker/requirements.txt`. Install [FFmpeg and FFprobe](https://ffmpeg.org/download.html#build-windows) and ensure both are available on PATH. The optional private settings `WORKER_FFMPEG_PATH` and `WORKER_FFPROBE_PATH` can point to their full executable paths.

The Community worker reads `WORKER_APP_URL` and `WORKER_TOKEN` from the existing ignored `.env.worker.local` or the process environment. Set the URL to the environment you intend to process. The app uses its existing server-side `LEARNING_WORKER_TOKEN_HASH`. Keep the worker credential private.

```powershell
.\.venv-worker\Scripts\python.exe worker/community.py --doctor
.\.venv-worker\Scripts\python.exe worker/community.py
```

Use Ctrl+C to stop the process. Run this loop alongside the existing curriculum/document worker. Text chat continues while media is queued. An attachment that has not been posted yet reappears in its discussion composer after a reload. A worker without FFmpeg and FFprobe can process images and PDFs while voice jobs wait for a capable worker. Failed attachments can be removed and uploaded again.

The launch limits are 5 MB per image, 10 MB and 40 pages per PDF, and 4 MB or 90 seconds per voice note. Private quarantine accepts signed uploads. The worker checks actual file content and compares file checksums with protected Vault originals. Published chat attachments are stripped image previews, raster PDF pages, or transcoded voice notes. A Vault link still uses the Vault’s existing access checks.

Community storage has a 50 MB per-account allowance and a 250 MB overall allowance. A signed upload temporarily reserves up to 10 MB until quarantine cleanup.

Media expires after 30 days by default. The retention setting applies to new uploads. Expiry closes access immediately, and the worker removes expired bytes when it runs. The original quarantine object can be purged after the signed upload ticket expires.

## Verify before promotion

Apply the Community migration after the existing learning and XP migrations. Test the feature with an eligible student, a student without a subscription, an assigned moderator, and an administrator. Set the staging host in the existing Supabase OAuth redirect allowlist for signed-in browser testing. Verify that the staged app and worker use the intended database and credentials before uploading files or creating test content.

The local integration suite uses the disposable Supabase stack and Edge. With the stack configured as in the existing learning integration tests, run `node tests/learning/study-local.mjs --hub`. It uses separate local accounts and browser sessions. For voice coverage, the fixture suite uses the portable FFmpeg and FFprobe test binaries under `test-results/community-ffmpeg`. The worker also supports system-installed binaries.

The migration passed a fresh database replay and a local Supabase reset. The Community integration test passed with separate eligible, unsubscribed, moderator, and administrator accounts. It covered private Realtime delivery and denial, concurrent room joins, invitation rotation and expiry, protected originals, purge, PDF and image previews, and browser voice recording and playback after reloading a queued draft. The 39 focused Node tests, 24 existing desktop and mobile Playwright tests, TypeScript, lint, and the production build passed. Use `npx playwright test --output test-results/playwright` to keep browser output separate from the local Supabase fixtures.
