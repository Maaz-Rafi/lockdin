# Run the staging document processor

1. Open the private [LOCKD.IN repository’s Actions tab](https://github.com/Maaz-Rafi/lockdin/actions).
2. Select **LOCKD.IN Document Processor**, click **Run workflow**, and choose the `codex/launch-release` branch for the current staging Preview.
3. Select **4** batch passes for an ordinary run, or up to **6** for a longer queue. Each pass checks for one document and one Community attachment. Start the run and open **Process the staging queue** to see its outcome.
4. Check the staging Resource Manager for **Ready** or the reason an upload failed. If the run reports no jobs, first check that your upload has entered the staging queue. A run can finish successfully with no work available.

The workflow runs on a standard Linux runner with a 15-minute job limit. It can start one staging run at a time. GitHub Actions Free usage and any other workflows share the repository owner’s included allowance. Keep paid Actions usage disabled.

The workflow uses two [repository Actions secrets](https://github.com/Maaz-Rafi/lockdin/settings/secrets/actions). `LOCKDIN_STAGING_WORKER_TOKEN` is the dedicated worker credential. Its SHA-256 hash belongs in Vercel Preview as `LEARNING_WORKER_TOKEN_HASH`. `LOCKDIN_STAGING_PREVIEW_SHARE_URL` is the revocable Vercel share URL for the exact Preview pinned in `worker/staging_batch.py`. If the share link expires, replace the GitHub secret with a new share URL for that same Preview. A replacement Preview requires checking its database target, updating the pinned hostname and creating a new deployment-scoped share URL. Keep the share URL and token private. GitHub needs no Supabase key or administrator credentials.

Worker inputs and outputs stay in private Supabase Storage. The runner uses ephemeral files for conversion and sends them back through signed URLs. Workflow logs report status only. Interrupted jobs may remain leased until the staging queue makes them eligible again.
