> **Managed learning update:** See [the current content, subscription, worker, and security guide](docs/managed-learning.md). It supersedes older demo-content and prototype migration instructions below.

# LOCKD.IN administrator access and approvals

Open http://localhost:3001/admin-login. Enter your separate admin password, or use Google as the configured owner (`maazrafi111@gmail.com`). There is no Demo Admin bypass. See SETUP.md for provider and server-key setup.

## Student approvals

`/admin/users` lists real profiles. New Google accounts start pending. **Approve** grants student access; **Revoke approval** returns the account to pending. Changes are saved to Supabase through server-side admin authorization. Students cannot approve themselves or change their role. Suspended/banned accounts stay blocked.

The student can click **Check approval status** on `/access-pending` after your decision. Access is rechecked on each student page/API request, on tab focus, and once per minute for an already open page.

Approval management requires the server-only `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`. If missing or invalid, the screen shows an actionable error. No sample users or simulated approval decisions are shown. Role toggles and simulated invitation creation/redemption have been removed.

## Other sections

Academic content, quizzes, battle data, and other management screens retain their existing sample/demo implementations. This login change does not turn those screens into database-backed services. Sign out from the admin header when finished. To reset your admin password, run `npm run admin:password` locally and restart the server.
