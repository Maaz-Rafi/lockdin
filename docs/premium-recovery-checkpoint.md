# LOCKD.IN Premium staging recovery checkpoint

Recorded 15 November 2026 (IST) before AI System 2.0.

| Component | Recovery reference |
| --- | --- |
| Tested source | Branch `codex/premium-staging`, commit `559a29bd6eee59934ff3918af6f80bf120671a76`, local tag `checkpoint/premium-staging-2026-11-15` |
| Protected Vercel Preview | [LOCKD.IN Premium Preview](https://lockdin-jkyw35vi6-hukum-sarkars-projects.vercel.app), deployment `dpl_JCPrwwfY4BKeo96v9zLLtnLSsvxv`, built from `8e0cc5c518f350c85002c99aba205daef14b4371` |
| Staging database | `lockdin-staging` (`hlhjukqalaprooxxqqje`), applied Premium migration `20261114225748` and combined reconciliation, notification, and Cron migration `20261114233134` |
| Staging Edge Function | `membership-webhook` version 3, bundle SHA-256 `587ddb0eaaaecedcb5e38c923b75c46d208733dcc3123c84bad35dc97cd999fc` |
| Staging scheduler | `lockdin-membership-reconciliation`, active every five minutes |
| Production reference | Vercel's latest Production deployment is `lockdin-jrbk8z30e-hukum-sarkars-projects.vercel.app`. This checkpoint used read-only hosted checks. |

The protected Preview predates the later backend commit. It uses the current staging database and Edge Function for notifications and reconciliation. The captured staging checkout records, test webhook and secrets live in their respective hosted services. This local Git checkpoint records source and configuration references. No database export or secret backup is included.

## Restore in staging

1. Use the existing protected Preview if available. To rebuild, check out the recovery tag in an isolated worktree and deploy only to the Vercel Preview environment. Confirm that Preview points to `hlhjukqalaprooxxqqje` and uses only the private Razorpay Test Mode keys. Register callbacks in staging if a replacement Preview has a new host.
2. Keep the staging purchase ledger and the applied migrations. On a replacement staging database, restore the schema and ledger from a private staging backup if available, or apply the migrations for a clean test environment. Use the remote migration names and versions above to recognize changes already applied.
3. Restore the Edge Function from the tagged `supabase/functions` sources and restore only the staging Cron job from `supabase/ops/staging-membership-cron.sql`. Reconfigure the Razorpay Test Mode webhook and private settings using the [Premium staging runbook](./premium-staging.md).
4. Check that Preview protection is active, the launch campaign is disabled, the webhook accepts a verified Test Mode payment, and the scheduled reconciliation reports success. Keep paid access tied to verified Test Mode records only.

## Verified and pending

- All three prepaid durations passed Razorpay Test Mode. Paid periods extended without overlap. A private purchase notice is present for one verified staging purchase. Five-minute reconciliation expired an abandoned Razorpay order, released its coupon, and returned HTTP 204 on the scheduled replay.
- Admin plan drafts and publishing, grants, payment review, campaign settings, and aggregate analytics exist. The plan editor shows a text summary. A preview matching the student pricing cards and a complete hosted admin workflow retest remain open.
- Promotions and coupons support percentage and fixed amounts, date windows, first-purchase rules, redemption caps, cohorts, stacking, and aggregate CSV export. The admin list combines Draft and Paused. Full hosted coverage for first-purchase and cohort eligibility, stacking, and simultaneous redemptions remains open. The abandoned-coupon scenario passed on staging.
- The 15-day shared IST trial and post-trial paid start passed isolated fixtures. The real campaign is disabled. A hosted end-to-end run with a separate test campaign remains open.
- A live captured payment with a deliberately missed webhook remains open. The recovery logic passed fixtures.
- Netlify feasibility has a paper estimate in the runbook. A protected Netlify deployment, measured traffic and resource usage, and an end-to-end compatibility run remain open.
