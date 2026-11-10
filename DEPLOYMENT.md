> **Managed learning update:** See [the current content, subscription, worker, and security guide](docs/managed-learning.md). It supersedes older demo-content and prototype migration instructions below.

# LOCKD.IN deployment

Source: https://github.com/Maaz-Rafi/lockdin (private repository, production branch `master`).
Production target: https://lockdin-iota.vercel.app
Vercel project: `lockdin`, in the user-confirmed `hukum-sarkars-projects` team.

## Runtime

This is a full Next.js application. GitHub stores the source; Vercel runs the server routes, authentication checks, and approval APIs. GitHub Pages cannot run these dynamic features.

The Vercel project uses the Next.js preset, Node 22.x, `npm ci`, and `npm run build`. Do not use a static export or publish `.next`/`public` as a replacement for the server application.

## Environment variables

Production requires:

- Config: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL=https://lockdin-iota.vercel.app`.
- Vercel Secrets: `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`.
- Optional: `GEMINI_API_KEY` (Secret) and `GEMINI_MODEL` if enabling the AI generator.

The existing local password hash and session secret are copied directly to Vercel without being printed. Do not commit `.env.local` or put server secrets in a `NEXT_PUBLIC_` variable. `.vercelignore` also excludes local environment files, logs, dependencies, and build/test artifacts from source uploads.

`scripts/configure-vercel-env.mjs` sends values to the official Vercel CLI through stdin, never as command-line arguments. It checks the linked project belongs to the expected team before writing variables. Its arguments are the installed CLI JavaScript entry path, the HTTPS production URL, and the expected Vercel organization ID. It configures production only; preview deployments are not given production secrets by this script.

Run `npm run security:approvals -- --all-private` before committing or uploading. It scans for configured private credential values without printing them, including the admin hash/session secret and local Vercel tokens. Values must only live in ignored local files or encrypted hosting environment settings.

## Google callback settings

In Supabase project `cbspfkhtjigovxjhfrst`, set the production Site URL to `https://lockdin-iota.vercel.app`. Preserve existing local redirect URLs and add exactly:

```text
https://lockdin-iota.vercel.app/auth/callback
https://lockdin-iota.vercel.app/auth/callback?next=/admin
```

The Google Cloud authorized redirect URI stays:

```text
https://cbspfkhtjigovxjhfrst.supabase.co/auth/v1/callback
```

Google login also requires the Google provider and consent-screen/test-user configuration described in SETUP.md. The admin password works independently. Student access requires real admin approval after Google sign-in.

## Updates and verification

Grant the Vercel GitHub app access to this private repository and connect it in the project's Git settings for automatic deployments from `master`. Alternatively, deploy the linked, committed source using the official CLI:

```powershell
vercel deploy --prod --yes --scope hukum-sarkars-projects
```

Keep `.vercel` and all environment files ignored. A production deployment should return 200 for `/`, `/login`, and `/admin-login`; anonymous student/admin API requests should return 401. Verify Google callbacks after updating Supabase URLs, and verify the actual admin password privately.

Practice XP remains local to each browser/account; localhost XP is not transferred to the production origin. Password attempt throttling is currently per server process/function instance; use a shared durable limiter or platform firewall rules when scaling public access across instances.
