# Production Environment Checklist — Release Gate

**Status: NOT CLEARED.** Prior Vercel inventory was names/scopes only; secret values were not inspected or changed. No current value is reproduced here.

The Preview install log for feature commit `0d8e31c0ed8c8ac118a6f7fd55b40b2f2ea290b3` reported 11 npm advisories (4 low, 7 moderate). This was not treated as a deployment failure and no automated dependency upgrade was run. Review the exact advisory paths before Production approval.

## Previously observed Vercel variable names

These names/scopes were listed in the read-only inventory dated 25 November 2026. Presence does not establish value correctness, project binding or feature readiness.

| Scope | Names observed |
|---|---|
| Production | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `NEXT_PUBLIC_APP_URL`, `LEARNING_WORKER_TOKEN_HASH`, `GEMINI_API_KEY`, `STUDY_FREE_TIER_CONFIRMED` |
| Preview | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `LEARNING_WORKER_TOKEN_HASH`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `LOCKDIN_OPENAI_LIVE_APPROVED`, `MEMBERSHIP_TEST_CHECKOUT`, `MEMBERSHIP_TEST_CHECKOUT_USERS`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` |

The inventory did not list `MEMBERSHIP_CHECKOUT_ENABLED`, `LOCKDIN_OPENAI_ACADEMIC_RUN`, `LOCKDIN_OPENAI_STUDENT_POLICY_APPROVED`, `LOCKDIN_GEMINI_APP_USE_APPROVED` or `LOCKDIN_AI_ENFORCE_APPROVED`. Keep checkout and student AI disabled. Do not add or enable these variables as checklist work.

## Callback and worker references

- Production app callback: `https://lockdin-iota.vercel.app/auth/callback`.
- Production Supabase provider callback: `https://cbspfkhtjigovxjhfrst.supabase.co/auth/v1/callback`.
- Staging Supabase provider callback: `https://hlhjukqalaprooxxqqje.supabase.co/auth/v1/callback`.
- App-side worker uses `LEARNING_WORKER_TOKEN_HASH`; worker-side names include `WORKER_APP_URL`, `WORKER_TOKEN`, and `WORKER_STORAGE_HOST`. Keep worker secrets separate and server-side. `.venv-worker` is absent, and processing has not been validated.
- `20261112113303_inbox_tasks.sql` conditionally installs `pg_cron`; current schedules, owners and execution logs were not reverified in this continuation.

Before release, an authorized administrator must open Vercel → project `lockdin` → Settings → Environment Variables and filter by Production and Preview; verify names and target scopes without copying values. Verify Production Supabase URL/key bind to `cbspfkhtjigovxjhfrst`, admin session configuration, canonical domain and Google OAuth callback; worker URL/token pairing and private storage; schedules/cron; monitoring and alerts; Razorpay onboarding and Live Mode approval; AI eligibility/privacy/cost gates; and rollback contact/runbook. Keep student AI and checkout disabled until separately approved.

The current application branch targets newer schema than the known 11-migration Production baseline. Never release based on variable presence alone. Require a rehearsed migration sequence and tested recovery point.
