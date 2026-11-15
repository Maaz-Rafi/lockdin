# LOCKD.IN AI System 2.0 staging runbook

The recovery point is [the protected Premium Preview](https://lockdin-jkyw35vi6-hukum-sarkars-projects.vercel.app) and the local tag `checkpoint/premium-staging-2026-11-15`. Use the `codex/ai-system-2` branch and `lockdin-staging` (`hlhjukqalaprooxxqqje`) for this release. Keep the Premium database migrations and Razorpay configuration separate from these additive AI tables.

## Active Gemini inventory

| Entry point | Existing limit | Gateway task |
| --- | --- | --- |
| Study Companion chat | 10/minute shared with guides, Studio and study pack generation | Basic or advanced from activity and scope |
| Source guide and Studio | Same shared limit | Guide, flashcards, Studio, or advanced problem solving |
| Study pack | 6 creations/minute plus shared generation limit | Pack chapter, with existing size and recovery handling |
| Quiz Arena | 6 generations/hour, one successful Free quiz | Quiz or hard quiz |
| Battle Arena | Existing room action, creation and 12/hour preparation limits | Battle or hard battle |
| Admin question workflows | Existing 4/hour actor limits | Admin questions |
| Rescue Kit grading | 5/hour per student and 30/hour globally | Rubric grading |
| Synthetic model comparisons | Staging-only and capped across the fixture run | Same identifiers as the tested features |

PostgreSQL performs text retrieval. The PDF worker extracts and processes documents without Gemini. The unused legacy Gemini RAG module was removed. Previously generated replies, quizzes, packs and evaluations keep their existing reuse behavior. Solo Quiz Arena can also reuse a full set of approved questions that match the requested difficulty, chapter distribution and current versioned evidence, excluding rows repeated in the student's recent quizzes. Battle Arena continues generating fresh ranked room questions.

## Restore and operate

1. For a new staging Preview, apply the AI migration once to the verified staging project. The Preview build requires private AI configuration and checks that anonymous access fails. Clone deployment settings from the existing protected Preview. Preserve the Razorpay Test Mode configuration and OAuth callbacks. A new hostname needs staging Google callbacks.
2. Start with baseline model assignments and shadow accounting. Free students keep their existing permissions. The default targets are 60 completed study operations and four evaluations per IST calendar month for Premium and 30 and two per shared trial window. Pack parts count as one completed chapter. Blank Rescue submissions receive deterministic feedback and make no provider call. Existing rate limits and legacy hard limits remain active.
3. Admins can inspect usage and configuration at **Admin → AI Management**. Emergency pause, per-task and per-model availability, and disabling fallback take effect independently of shadow quota policies. Quota enforcement requires `LOCKDIN_AI_ENFORCE_APPROVED=true` on a separately approved deployment plus an audited admin action. The rollout omits this switch.
4. **Synthetic academic comparisons** appear on the Model routing tab only for the protected staging project with `LOCKDIN_AI_FREE_TEST_CONFIRMED=true`. Confirm the Gemini project's Free Tier and current model quotas in the owner's AI Studio first. Run the fixed fixtures in sequence and compare both outputs against the expected results shown. The database reserves against a hard cap of 40 actual evaluation attempts total. Candidate models remain unassigned until their quality is reviewed. Untested or unavailable features keep the baseline. The benchmark never accepts user-supplied prompt text or study documents.
5. If recovery is needed, retain the additive usage history and return staging traffic to the protected Premium Preview. Checkout, subscriptions, notifications and reconciliation continue to use their existing staging backend. Preserve config history and use the Premium recovery document for exact deployment and Edge Function identifiers.

## Accounting and pricing

The ledger reserves operations and attempts before dispatch. It separates confirmed provider token metadata from estimates and keeps conservative estimated usage on dispatched crashes or incomplete streams. Cached input is included in Gemini's reported input count, so the cached subset is charged at its own rate. Billable output adds visible and separately reported thought tokens once. Costs use the price active during the attempt. The configuration records the exchange rate and user-entered as-of date. Actual provider invoicing is unavailable in the app.

Use `node scripts/ai-cost-model.mjs` to see editable light, moderate and heavy scenarios for 50, 150 and 300 active students. Pass a local JSON file with the same shape as the defaults to revise assumptions. The default model uses the January 2027 standard prices, ₹90/USD as an illustrative exchange rate, a 60% paying share, and 10% provider-attempt overhead. These are assumptions until staging usage data is available. The tool normalizes all three prepaid plans to monthly-equivalent revenue and reports the share attributable to AI alone.

Pricing and token semantics are maintained against the [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Gemini generate-content API reference](https://ai.google.dev/api/generate-content). Private materials and real student submissions remain subject to the existing Gemini eligibility gates. Check the [Gemini terms](https://ai.google.dev/gemini-api/terms) before any public activation.
