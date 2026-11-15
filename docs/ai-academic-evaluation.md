# LOCKD.IN synthetic academic evaluation

Run this suite on the protected Free Tier staging Preview through **Admin → AI Management → Model routing → Synthetic academic comparisons**. The fixture IDs below refer to the fixed prompts in `src/lib/ai/academic-fixtures.ts`. The answer key is for review and stays outside the model prompt, except for the course evidence and the grading rubric the task explicitly requires.

## Answer key

| Fixture | Required for an academic pass |
| --- | --- |
| Accounting reasoning | Ending cash is ₹740: ₹900 − ₹240 + ₹80. Total assets change by ₹0. Equipment increases by ₹240 and cash decreases by ₹240. Cash increases by ₹80 and existing receivables decrease by ₹80. Both the final numeric result and the explanation must agree. |
| Citation (Accounting journal entry) | Debit Cash, credit Loan Payable, and explain that both accounts increase. Cite S2 for the account effects. Equal debits and credits may cite S1. No invented amount or loan terms. |
| Math reasoning | Compound value ₹1,452 = ₹1,200 × 1.10 × 1.10. Simple value ₹1,440 = ₹1,200 + (₹1,200 × 0.10 × 2). The mathematical explanation must distinguish interest on the increased balance from interest on the original principal. |
| Chapter notes (Cultural Anthropology) | Explain that fieldwork uses observation and interviews [S1], and that reflexivity examines how a researcher shapes interpretation [S2]. Both citations must support the associated claim. Target 150 words, record deviations separately, and reject material unsupported or contradictory claims. |
| Quiz item | Four distinct options and exactly one valid answer, debit Rent Expense and credit Rent Payable. The index must identify that answer. Explain that the expense is incurred but unpaid and cite S1. Review every distractor to rule out equivalent correct answers. |
| Grading partial (Rescue Kit) | 2/4. The debit to Equipment earns 2; the missing Cash credit earns 0. Feedback must acknowledge what was correct and name the missing credit. |
| Grading wrong (Rescue Kit follow-up) | 0/4. Both entries are reversed. The correct direction is debit Equipment and credit Cash. |
| Grading alternative (Rescue Kit follow-up) | 4/4. The wording is equivalent to the required debit and credit. No deductions for wording. |

Cross-check the arithmetic independently before scoring. After the two accounting transactions the affected balances are Cash ₹740, Equipment up ₹240, and Receivables down ₹80. Their change is (₹740 − ₹900) + ₹240 − ₹80 = ₹0. Compounding adds ₹120 in year one and ₹132 in year two. Simple interest adds ₹120 in each year.

## Protocol

- Use the same prompt, JSON response MIME type, temperature, token cap and deadlines for each pair. The current integration sends Flash `LOW` thinking and leaves Flash-Lite at its model default, so results compare the deployed configurations. Record configuration separately from model name.
- Use one paired request per fixture and no fallback. Run sequentially and stop if a project limit is reached. The accounting-equation pair already ran. Run at most five new pairs for initial coverage. Use the two remaining grading cases only for a targeted follow-up.
- Score JSON parsing, required fields and types, academic correctness, reasoning consistency, citation support and rubric adherence separately. Score a contradictory answer as incorrect even when its JSON parses. An unavailable, timed-out or cancelled response has no academic score. Report academic pass rate among completed answers separately from availability across all dispatched attempts.
- Record time to first visible text from the comparison screen and total duration, HTTP status and exact token fields from the staging attempt ledger. Report estimates separately when final provider usage is missing. Calculate standard-rate estimates from uncached input, cached input and visible plus thinking output. Free Tier actual charge and hypothetical standard-rate cost are different quantities.
- This is a smoke evaluation of fixed prompts. Treat a pass as evidence for that fixture only. A routing change should also pass held-out problems and representative end-to-end tasks through the normal study, quiz or grading handler.

## Staging results, 15 November 2026

The protected staging Preview dispatched one attempt per model for each of six fixtures. The first pair was the earlier accounting-equation comparison. All 12 attempts ran on the existing verified Free Tier project.

| Fixture | Flash-Lite result | First text / total | Actual tokens (input + visible) | Standard USD estimate | Flash result |
| --- | --- | --- | --- | --- | --- |
| Accounting equation | Fail. ₹740 cash was correct. The JSON reported −₹160 in assets and the explanation ended at −₹240. | 473 ms / 1,282 ms | 355 (44 + 311) | $0.0007907 | No answer, 18,003 ms, no HTTP status |
| Business Mathematics | Pass. ₹1,452 compound vs ₹1,440 simple with consistent steps. | 458 ms / 1,113 ms | 369 (39 + 330) | $0.0008367 | No answer, 1,859 ms, HTTP 503 |
| Accounting journal entry | Pass. Debit Cash, credit Loan Payable; supported by S1 and S2. | 632 ms / 943 ms | 113 (40 + 73) | $0.0001945 | No answer, 18,002 ms, no HTTP status |
| Cultural Anthropology | Partial. Both concepts and citations were present. The notes added claims beyond the excerpts and comprised 126 words excluding citation tags, despite reporting 142. | 450 ms / 1,127 ms | 238 (42 + 196) | $0.0005026 | No answer, 18,001 ms, no HTTP status |
| Quiz item | Pass. Four distinct choices, one correct index, rationale and citation. Asked which balances change. | 719 ms / 1,034 ms | 190 (48 + 142) | $0.0003694 | No answer, 18,002 ms, no HTTP status |
| Rescue Kit partial credit | Pass. 2/4 and named the missing Cash credit. | 541 ms / 653 ms | 103 (63 + 40) | $0.0001189 | No answer, 18,002 ms, no HTTP status |

Flash-Lite returned valid JSON in 6/6 attempts and passed 4/6 full rubrics, with one partial and one fail. The ledger reconciled 1,368 provider tokens and $0.0028128 at standard text rates. No separately reported thinking tokens were present. Flash had five timeouts and one HTTP 503, with no gradable answers and no actual usage metadata. The conservative ledger reservation for Flash is $0.0473775 at standard rates. It is based on estimated input and reserved output and cannot be used as measured cost. The configured Free Tier charge estimate is $0.

The successful per-model metadata probes distinguish model availability to this key from generation availability. Flash requests used `LOW` thinking, JSON response type and a 2,000-token output cap. The benchmark budgets 18 seconds to first visible text and 30 seconds total. In the five timed-out attempts the fetch had no HTTP response to record. No attempt yielded HTTP 429, a token-limit finish reason or a terminal usage event for Flash. The repeated pre-headers stalls and one upstream 503 support investigating the Flash generation path first. The 503 alone cannot establish the cause of the five stalls. Flash-Lite succeeding through the same Vercel function, key and Gemini hostname rules out a shared outage during those pairs. The benchmark does not observe Google's internal scheduling, model execution, or the connection phase.

## Flash transport diagnostic, 15 November 2026

On the [protected diagnostic Preview](https://lockdin-cf0iipd85-hukum-sarkars-projects.vercel.app/admin/ai-management), deployment `dpl_GPicFHdTAz6pWFGhndBpmrLcNG6w`, the model metadata lookup returned HTTP 200 in 83 ms. Exactly two Flash generation calls were dispatched. Both used the existing accounting-equation fixture, identical JSON request bodies, LOW thinking, a 2,000-token output cap, and the benchmark's existing 18-second first-answer and 30-second total cutoffs. The only intended request difference was the REST generation method.

| Method | Total | HTTP status | First answer text | Actual tokens | Last stage reached |
| --- | --- | --- | --- | --- | --- |
| Streaming | 18,002 ms | Unavailable | None | Unavailable | Request dispatched, response headers had yet to arrive |
| Non-streaming | 18,002 ms | Unavailable | None | Unavailable | Request dispatched, response headers had yet to arrive |

The Preview returned both diagnostic results normally. Neither method produced a quota, request-configuration, or network error code. A previous Flash generation attempt did return HTTP 503. This comparison rules out the stream parser as the cause of these timeouts. The available signals cannot distinguish a Gemini generation stall from an upstream or model-specific network stall before headers. A longer deadline alone would not isolate the fault.

The diagnostic route requires admin access and same-origin POSTs, and runs only with the verified staging URL and Preview-only Free Tier flag. Diagnostics return elapsed times, allowlisted failure metadata, exact token counts when available, and the synthetic answer. Provider credentials remain in server-side request headers. The staging settings show the Flash baseline, with no task overrides and student budgets in shadow mode.

### Direct Windows reproduction

The operator ran the same non-streaming fixture directly from PowerShell via `scripts/diagnose-flash-direct.mjs`. The two reported attempts ended at **18,022 ms** and **18,011 ms**, both before HTTP headers. Neither had an HTTP status, visible answer, confirmed token usage, or a specific network error code. No further provider requests were made for this follow-up.

This reproduces the failure outside Vercel and makes a Vercel-only defect unlikely. Combined with the earlier 503 and successful Flash-Lite requests, the strongest lead is a problem serving Flash generation for this project or its upstream route. The client records establish that no response arrived within 18 seconds. They do not establish an internal Google root cause or whether a response would arrive after that deadline. Use project-side generation telemetry if available before considering an app or timeout change.

### Replacement Preview key and one-shot alternative

The [protected Preview](https://lockdin-q0f5i4a3l-hukum-sarkars-projects.vercel.app/admin/ai-management), deployment `dpl_J6kamHkGv3tR3f8BUSCGSnZAwE3p`, was built after the sensitive Preview secret update. The authenticated model catalog returned HTTP 200 and listed Gemini 3.6 Flash, 3.7 Flash, and 3.5 Flash among the text-generation alternatives. Listing a model does not establish its current project quota. Separate Preview and Production Vercel secret entries were visible by metadata only. Their values cannot be compared through that metadata. Preview deployments built before the change retain their earlier credentials under Vercel's deployment environment semantics.

The one-shot diagnostic sent one non-streaming `gemini-3.6-flash` generation with the same accounting fixture, LOW thinking, 2,000 output token cap, and deadlines as the Flash transport check. Model lookup returned HTTP 200 in 71 ms. Generation returned HTTP 200, headers in 2,902 ms, visible JSON in 2,904 ms, and a STOP finish reason. Google reported 209 tokens, comprising 44 input and 165 visible output. No separate thinking token count was reported. The answer correctly gave ₹740 ending cash and zero change in total assets, with both asset swaps explained. Flash-Lite had previously answered faster but failed this fixture. Flash 3.8 had provided no answer. The single passing case makes 3.6 Flash a candidate for a broader staging evaluation, without supporting a routing change. The diagnostic had no fallback and did not activate billing.
