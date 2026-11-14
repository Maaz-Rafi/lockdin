
# Premium staging runbook

Use the existing protected LOCKD.IN Preview and the `lockdin-staging` Supabase project (`hlhjukqalaprooxxqqje`). Checkout accepts Razorpay Test Mode credentials only. The app and webhook verify the project independently. Use synthetic accounts, transactions, and academic content for tests.

## Configure Razorpay Test Mode

1. Open the Razorpay Dashboard, switch to **Test Mode**, then generate a test API key. Save its ID and secret directly in Vercel Preview variables `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. The key ID starts with `rzp_test_`.
2. Save that same Test Mode key pair as Supabase Edge Function secrets on the staging project. Add a separate random `RAZORPAY_WEBHOOK_SECRET` there. Use the same webhook secret in Razorpay when adding the Test Mode webhook. The protected Vercel Preview keeps its existing access policy.
3. Point the webhook at `https://hlhjukqalaprooxxqqje.supabase.co/functions/v1/membership-webhook`. Select `payment.captured`, `order.paid`, `refund.processed` and the dispute creation, closure, win, and loss events available in the dashboard. The Edge Function authenticates the exact raw body with Razorpay's signature. JWT verification at the Edge gateway must be disabled specifically for this function so Razorpay can connect.
4. Set `MEMBERSHIP_TEST_CHECKOUT=true` on Preview, redeploy the verified commit, then sign in using a synthetic student. Open **Subscription Plans**, review the total, and complete a test payment using a Razorpay test method. Use **My Subscription** to resume or reconcile an incomplete test payment. Use a second account to verify access isolation.

Staging reconciliation uses the five-minute Supabase Cron job in `supabase/ops/staging-membership-cron.sql`. Install it on the verified staging project after applying the reconciliation migration and deploying the updated Edge Function. Cron contacts the function only when checkouts are due. It uses a short-lived, one-time token minted in the database, so setup needs no additional shared secret. Each run claims up to eight records with database leases. Failed reads can retry after five minutes. Orders awaiting capture are rechecked after 20 minutes, and unpaid orders are checked every six hours until seven days after their reservation deadline. The admin **Payments** screen can reconcile individual orders sooner.

For an unexpected discounted capture after release, check the payment in Razorpay Test Mode, issue the required test refund there, then reconcile the purchase in the app. Checkout preserves snapshots and keeps old orders visible. Full refunds revoke only the associated period. Partial refunds and open disputes remain available for review.

Verified purchases create one private **Premium purchase confirmed** notification in the bell and inbox. It links to **My Subscription**. Replayed webhooks do not create another notification. Existing purchases retain their prior notification history.

## AI eligibility and usage

AI modes are off until explicitly configured. `MEMBERSHIP_AI_MODE=synthetic` is limited to local development and the protected staging Preview. On Preview, add only the UUIDs of dedicated synthetic student accounts to `MEMBERSHIP_AI_STAGING_USERS`. Use synthetic academic data and prompts for staging generation. Existing saved study records remain accessible where their source permissions permit it.

Before considering an eligible public AI mode, review the audience, age and region under Google's terms. `MEMBERSHIP_AI_MODE=approved-sources` also requires `MEMBERSHIP_AI_ELIGIBILITY_CONFIRMED=true` and `MEMBERSHIP_AI_PUBLIC_SOURCES`, a comma-separated list of explicit `resource-id:version-id` or `topic-id:description-sha256` approvals for reviewed public course material. Replacing a document or editing a topic requires a fresh approval. Public mode supports fixed-prompt source guides, Studio aids, Quiz Arena, and Battle Arena. Keep open chat, study packs, submitted answers, and private sources out of unpaid Gemini generation.

Set positive integers for `MEMBERSHIP_AI_USER_REQUESTS`, `MEMBERSHIP_AI_USER_TOKENS`, `MEMBERSHIP_AI_SHARED_REQUESTS`, and `MEMBERSHIP_AI_SHARED_TOKENS` based on verified provider allowances and headroom. Budgets cover the day in Asia/Kolkata and reserve capacity on each attempted provider request, including fallback. Token accounting is a conservative reservation based on prompt bytes, output allowance, and overhead. Provider rate limits still apply independently.

## Hosting and rollback

Keep the staging deployment protected while testing. Vercel Hobby is restricted to personal noncommercial use. At 500 requests, 80 MB of app delivery, and 110 seconds of 1 GB function compute per active student per month, plus two live deploys, Netlify Free uses about 130, 331, and 632 credits for 50, 150, and 300 active students. The 300-credit hard limit, 60-second synchronous request ceiling, and 20 MB streamed response ceiling make it unsuitable to rely on at current modeled exam-week load without measured headroom and compatibility work. Supabase Storage egress has its own allowance. Cloudflare Workers Free needs an OpenNext compatibility test and CPU measurements before considering a move. Render Free has idle spin-down. Retain the existing protected staging host and defer any commercial host decision until observed traffic, provider eligibility, and the launch budget are reviewed.

Before release, capture the current deployment and commit and export the billing schema and data privately. If checkout has to stop, disable `MEMBERSHIP_TEST_CHECKOUT` first, keep the webhook and reconciliation active for existing purchases, and confirm pending payments have an owner. Keep the additive tables and ledger available when rolling the Preview code back. The previously deployed preview can still read legacy grants, but will not recognize new paid or trial access until the billing release is restored. Do not drop captured purchases to roll back code.
