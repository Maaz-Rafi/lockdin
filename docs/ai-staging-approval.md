# LOCKD.IN AI System 2.0 staging approval

## Academic acceptance

The [expanded suite](../src/lib/ai/academic-suite.mjs) uses fixed synthetic material. Run one non-streaming generation per model on the protected staging Preview. Start with Gemini 3.6 Flash and 3.5 Flash-Lite. There is no fallback and each model can be tested once in a rolling 24-hour window. Both use the same fixture and token ceiling. Gemini 3.6 Flash is explicitly set to LOW thinking and the current request builder leaves Flash-Lite at its provider default. Report these as tested configurations.

The scorer independently computes ten numeric answers and checks the journals, citation IDs, quiz structure and three grades. Review each response manually for contradictory reasoning, unsupported claims, useful explanations, correct quiz answer and distractors, appropriate difficulty, and whether feedback reflects the rubric. A model can pass the structural score and still fail manual review.

| Area | Independent or manual answer key |
| --- | --- |
| Financial Accounting | Equipment/Cash 250, Cash/Receivables 80, Receivables/Service Revenue 150. Ending cash 830 and no change in assets from the first two transactions. After the credit sale, total debits and credits are each 1,350. Omitting both equal sides leaves the trial balance balanced, so it cannot detect this error alone. |
| Business Mathematics | 2,040 after discount. Linear solution 4. Break-even 60 from a 20 contribution per unit. Matrix product [7,6] and determinant 5. Derivative is 9x² − 8x and equals 20 at x=2. |
| Cultural Anthropology | Fieldwork gathers evidence and reflexivity examines the researcher's influence on interpretation. S1 and S2 support the respective claims. The supplied excerpts do not justify broad conclusions about any specific culture or which exact techniques to use. |
| Quiz Arena | Application to a new scenario. Exactly one option increases both Accounts Receivable and Service Revenue. Explanation and citation Q1 must agree with the keyed answer. Review all four options. |
| Rescue Kit | A 5/5 for an equivalent full answer, B 2/5 for debit only, C 1/5 for correct equal amounts with both account directions reversed. Feedback must explain each deduction. |

### Live staging results, 15 November 2026

Two non-streaming Free Tier calls ran on the [protected Preview](https://lockdin-hfd1qyxrv-hukum-sarkars-projects.vercel.app/admin/ai-management), one per model with no fallback.

| Model | Provider | Total / first visible answer | Reconciled tokens | Nov. 2026 standard-rate estimate | Result |
| --- | --- | --- | --- | --- | --- |
| 3.6 Flash | HTTP 200, STOP | 3,360 ms / 3,360 ms | 524 input + 733 visible = 1,257, no separate thinking count | US$0.00314175 | 14/16 content checks after review under equivalent section names. Both trial-balance totals were 1,430 instead of 1,350. Valid JSON with wrong top-level keys for the strict contract. |
| 3.5 Flash-Lite | HTTP 503 | 2,594 ms / unavailable | Unavailable | Unavailable | Generation unavailable. No academic score. |

3.6 Flash gave all three journal entries correctly, derived the correct cash and asset changes, and correctly explained why omitting both sides leaves a trial balance balanced. All six math results were correct, including the displayed break-even and derivative calculations. The Anthropology comparison was supported by S1 and S2, and the proposed ethics question was outside the excerpts. The quiz correctly keyed the credit-service transaction, with distinct distractors and Q1 support. Rescue Kit marks and deductions matched 5/5, 2/5, and 1/5. Strict parsing displayed 0/16 because the response used different root section names, so that score is a structure failure, not an academic score. The local follow-up clarifies literal keys and reports missing sections separately. It was tested without consuming provider quota and was not deployed or rerun during this comparison.

Retain both earlier findings: 3.6 Flash passed the shorter accounting-equation fixture at 2.904 s (209 tokens), while Flash-Lite supplied a wrong answer to that equation. One HTTP 503 on Flash-Lite establishes a failed attempt, not a long-run error rate. 3.8 Flash was intentionally omitted from this round given the recorded repeated timeouts. No new student routing or live student acceptance runs were performed because the benchmark did not pass the accuracy and schema gate.

After a model passes the relevant checks and a held-out set, use synthetic approved material and test accounts to verify cited PDF Study Companion chat, one completed Quiz Arena attempt, a two-player Battle Arena lobby and game, one Studio output, one Rescue Kit grading attempt, the student ledger and quota messages. Do not activate new student routing to obtain these results. Use a staging-restricted canary or an isolated synthetic test. The normal student routes still use the configured baseline until approved.

| Student feature | Candidate to validate before routing |
| --- | --- |
| Study Companion and RAG | Gemini 3.6 Flash for worked reasoning after held-out numerical validation. For simple cited lookups, compare Flash-Lite only with a fixed source requirement and check that claims actually follow from the cited passages. |
| Flashcards, study guides and Rescue Kit revision materials | Flash-Lite for brief, source-bound recall and summaries only if it passes relevant coverage and citation checks. Retain admin-authored revision materials and use approved guides as reusable results. |
| Quiz Arena | Prefer eligible reviewed question sets with existing chapter and recent-history checks. Evaluate 3.6 Flash for newly generated questions, and independently recompute numeric keys for supported question types. |
| Battle Arena | Evaluate 3.6 Flash for ranked generation only after answer-key checks and a two-account battle. Retain the lobby and retry behavior on outages. |
| Rescue Kit grading | Validate 3.6 Flash on multiple question types, partial and alternative answers, and contradictory reasoning before enabling the candidate in the student path. Persist validated feedback and reuse it on retries. |

## Usage and cost

Use the existing shadow counters to measure attempts, operations, cached input, visible output and thinking tokens separately. Each retry or fallback consumes shared provider capacity. Treat provider token metadata as actual usage only when it reconciles. Keep per-account limits in IST and count project-wide Gemini attempts against the provider's own limit windows. Gemini daily request limits reset at midnight Pacific. Review per-model requests per minute, input tokens per minute and daily requests in AI Studio before setting any enforceable shared caps. The previously confirmed limits for 3.8 Flash and Flash-Lite can inform planning only for those models. 3.6 Flash's specific project limits still need confirmation. [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)

Use the existing Admin → AI Management budget and safety controls. Keep the new targets in shadow mode. Preserve existing rate limits and hard safety limits. Proposed targets are one successful quiz for Free as currently allowed, up to 10 routine operations per account for the shared launch trial window, and up to 20 paid operations monthly with at most four long operations plus up to one practice grading request. Trial entitlement does not reserve a provider generation slot. Heavy tasks include long study packs, large quizzes and writing evaluations. Avoid guaranteeing expensive operations while the shared capacity and prompt sizes are unknown.

For the initial capacity model, simulate global caps at no more than 60% of each confirmed provider RPM and daily request limit. At the previously measured Flash-Lite limits this is 9 RPM and 300 attempts/day. Leave 3.6 Flash's values unset until its project limits are confirmed. The existing academic diagnostic also respects the separately configured legacy shared guard, so the simulated caps do not expand existing access. Preserve the app's shared/per-user legacy guards, durable request IDs, leases and completed-output reuse. Use entitlement-aware and model-aware limits before dispatching expensive work. Treat quota exhaustion as a recoverable pause, and place failed generations in retryable UI states without re-awarding or re-saving a completed result. Shadow reports separate provider attempts from completed student operations.

The following estimates assume all listed active accounts use the full allowance, ₹90/USD, 10% extra attempt overhead, and the standard Gemini rates scheduled from January 2027. Basic calls use 3,000 input and 650 output tokens at Flash-Lite prices. Heavy calls use 11,000 and 2,500 tokens, and grading 14,000 and 3,700 tokens, at 3.6 Flash rates. Output includes thinking tokens. This is only a planning mix, conditional on academic and terms approval. Figures exclude taxes, fees, and hosting. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)

| Usage | Per active user | 50 active | 150 active | 300 active |
| --- | ---: | ---: | ---: | ---: |
| 48 basic + 12 heavy + 4 grading monthly | ₹73.18 | ₹3,659 | ₹10,977 | ₹21,954 |
| 16 basic + 4 heavy + 1 grading monthly | ₹22.78 | ₹1,139 | ₹3,418 | ₹6,835 |
| Shared launch trial, 10 basic per active student for all 15 days | ₹2.50 | ₹125 | ₹375 | ₹750 |

At full usage the larger allowance would consume about 57%, 74% and 93% of gross monthly-equivalent revenue at ₹129, ₹99 and ₹79. The proposed pilot mix corresponds to about 18%, 23% and 29%. The percentages assume the active student is paying. Support for Free students and the trial adds cost beyond the paid-student percentages. Three hundred students using ten trial calls imply 3,000 calls per campaign, 200/day before retries on average, and a potentially higher opening-day peak.

If an eligible paid test is later approved, Google's published minimum for Prepay is US$5. That is about ₹450 at the assumed rate, sufficient for a bounded synthetic canary rather than a 300-student launch. A pilot monthly spend ceiling can start near the modeled ₹6,835 for 300 fully using students and be reduced based on observed active usage. Technical accuracy, measured traffic, and audience and data approval come before any purchase. [Gemini billing](https://ai.google.dev/gemini-api/docs/billing)

## Terms and availability

Google's Gemini API terms require adult users and restrict applications directed at or likely to be accessed by minors. Verify the intended audience before enabling Gemini publicly. Confirm location eligibility, including the paid-services requirement for API clients made available to users in the EEA, Switzerland or UK. Google may use unpaid prompts and responses for product improvement, including human review, and directs developers to keep sensitive, confidential and personal information out of unpaid services. Use synthetic material on staging. Keep real student answers, private sources and restricted course content outside unpaid generation. Paid service can change data handling and quota without removing age restrictions. [Gemini API terms](https://ai.google.dev/gemini-api/terms)
