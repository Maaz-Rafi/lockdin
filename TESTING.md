> **Managed learning update:** See [the current content, subscription, worker, and security guide](docs/managed-learning.md). It supersedes older demo-content and prototype migration instructions below.

# LOCKD.IN verification

## Focused checks

```powershell
npm run test:auth
npm run test:xp
npx tsc --noEmit
npm run build
```

## Browser and API integration

Stop the normal development server before running either command; these tests create a temporary Next.js server on port 3001.

```powershell
npm run test:auth:integration
npm run test:xp:browser
```

Microsoft Edge is required. Tests use a local Supabase test double and temporary runtime credentials. They never overwrite `.env.local` or change live accounts. The tests cover Google callbacks, pending/approved/revoked student access, admin password/Google login, real identity and settings, API authorization, self-approval rejection, unavailable providers, expired/forged sessions, logout, and throttling. The XP variant also checks per-student accumulation, navigation/reload/browser restart, cross-tab updates, malformed records and failed-save messaging.

Auth unit tests cover verified Google identity, profile status handling, redirect safety, password hashing, session expiry, and login throttling. XP unit tests retain compatibility with stored demo records while verifying zero-balance real accounts and student isolation.

## Approval-key exposure audit

Run `npm run security:approvals` to check the configured privileged key against public environment values, browser build assets, application log files, Git-visible working files, staged blobs, and reachable Git history. The script reports only booleans and counts; it never prints the key, matching contents, or its encoded forms. After starting localhost:3001, run `npm run security:approvals -- --live` to also inspect public login responses and verify anonymous GET/PATCH approval requests return 401 without exposing the key. Run it again after changing the key or rebuilding.

Privileged client creation is restricted to the `server-only` approval helper, which independently validates administrator access before reading the key. Both approval endpoints also authenticate first. Regression tests verify anonymous and student requests make no privileged calls, backend errors are sanitized, and server console output excludes the fixture credential.

## Hosted database checks

The auth-only migration has been applied and checked using rollback-only synthetic users. Verified: profile defaults ignore role/status supplied in user metadata; RLS isolates users; students cannot approve themselves or escalate roles; approved users can update their own display fields. Supabase security advisors reported no issues after the migration.

## Live acceptance after credential setup

Configure Google OAuth and the server-only approval key using SETUP.md. Check: student Google login → pending → admin approval → access → revoke → blocked. Confirm your owner Google account can enter admin and another Google account cannot. Verify your real admin password privately in the browser; never share it in chat.

`npx playwright test` provides public-page and anonymous-route smoke checks against a production build on port 3005. Signed-in journeys are covered by the isolated integration commands above.
