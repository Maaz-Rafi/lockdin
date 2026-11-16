# LOCKD.IN staging performance verification

The [baseline Preview](https://lockdin-eehbvtnum-hukum-sarkars-projects.vercel.app) was deployed from `b57e6bfc6b05704e0511013e7a8993a91e1bc44a`. The [revised Preview](https://lockdin-mwjksvqpk-hukum-sarkars-projects.vercel.app) was deployed from `ffdc157313b9f877e33d01f2a616e09e8858ab15` as `dpl_8HmSpViJRmR9oiV7W2FQaRbGkbAk`. Both point to staging. The staging database is in Sydney. The baseline Vercel deployment used Virginia. The revised Preview uses Sydney through its deployment flags.

## Reproducing the comparison

From the same network, run `vercel curl <route> --deployment <preview> -- -s -o <null-device> -w "%{http_code} %{time_starttransfer} %{time_total} %{size_download}"` four times per route for each Preview. Use the first observation and the median of the remaining three. The first observation is not a verified cold start. These are response timings without browser rendering. Every sample below returned HTTP 200.

| Route | Baseline first | Revised first | Baseline repeat median | Revised repeat median |
|---|---:|---:|---:|---:|
| Homepage | 1.64 s | 1.21 s | 0.39 s | 0.68 s |
| Login page | 2.75 s | 1.79 s | 1.33 s | 0.69 s |
| Featured-exam API | 2.90 s | 0.89 s | 1.35 s | 0.58 s |
| Public announcements API | 0.94 s | 1.18 s | 1.25 s | 0.62 s |

The region move and application changes were tested together. The four-sample groups do not establish how much each change contributed or how the application behaves at peak traffic. The announcements endpoint still queries live data. Homepage repeat timings varied and did not improve in this sample.

A separate read-only smoke test sent eight featured-exam requests with four in flight at most. All returned HTTP 200. Median time to first byte was 0.58 s, with a 1.46 s maximum.

Staging statement statistics before the change showed 3,193 featured-exam calls averaging 0.55 ms of database execution and 464 membership calls averaging 15.75 ms. Representative published resource and syllabus queries ran about 2.5 ms each with existing indexes. The database evidence did not justify adding an index. Transport, request volume, transferred payloads, and browser work are separate from those SQL timings. [Supabase statement statistics](https://supabase.com/docs/guides/database/extensions/pg_stat_statements)

## Catalog and access checks

The Dashboard previously read the full catalog, including resources, syllabus and both progress datasets. Its new endpoint projects the subject, chapter, topic and topic-progress fields it renders. In the local synthetic fixture, the projected JSON was 69,781 bytes compared with 80,066 bytes for the full catalog. A warm Dashboard fetch makes two catalog data reads before serialization, for the catalog revision and student topic progress. Neither count includes authorization. The production build emits the document viewer as a dynamic import. Whole-route JavaScript transfer differences have not been measured.

The authenticated catalog uses a database revision in its server cache key. Same-transaction statement triggers refresh that revision after writes to chapter, topic, subject and syllabus metadata. Tests verified that warm reads reflected admin publication, edits and archival, as well as a directly imported and then removed chapter. Two synthetic accounts retained separate progress and immediate membership revocation. Student and anonymous roles cannot read the revision table. The protected Preview redirected a signed-out dashboard request through the app and returned HTTP 401 from the catalog API. Document access and AI authorization continue to query live permissions.

The build, TypeScript, focused lint, 46 learning tests, 10 authentication tests, and the local AI accounting SQL fixtures passed. Local browser and API runs passed Vault, private previews, Rescue Kit, Community persistence and Quiz Arena. The combined Battle Arena run reached scoring, then reproduced the previously recorded timeout waiting for a live notification toast.

## Signed-in follow-up

The follow-up used the same authorized staging student in the same browser before and after. Both Previews run in Sydney. The [Vault optimization Preview](https://lockdin-ozh9d0x0f-hukum-sarkars-projects.vercel.app) runs `8c1ed808b693f19f18e48f123a67586faf6f4765` as `dpl_FXzA3nYMe7wvYFYQrLPuqp5YDsK6`. Each timing starts at browser navigation and ends when the Dashboard subject link or the Vault resource-type filter becomes visible. The times include automation overhead. The mobile layout uses a 390 × 844 viewport on the same connection, without network or CPU throttling.

| Signed-in route | Before, seconds | After, seconds | Median before → after |
|---|---|---|---|
| Dashboard desktop | 1.72, 1.20, 1.36 | 1.43, 1.41, 0.93 | 1.36 → 1.41 |
| Vault desktop | 4.08, 3.58, 2.90 | 2.38, 2.18, 1.61 | 3.58 → 2.18 |
| Dashboard mobile layout | 2.33, 1.24, 1.19 | 1.03, 1.02, 1.16 | 1.24 → 1.03 |
| Vault mobile layout | 10.34, 2.48, 2.07 | 1.94, 1.84, 2.23 | 2.48 → 1.94 |

Vault took 1.25 s to show its heading on a single baseline client transition while its catalog was still loading. A single baseline Subjects-to-course transition took 2.63 s to show the course heading. These observations identify delayed content loading but lack matched repeat samples. Private document preview transfers, whole-route JavaScript and physical mobile network timings remain unmeasured.

Vault now requests its own projection. It omits progress and syllabus data and reads active-version permissions through the existing resource foreign key in the same live query. On the optimized Preview the full response contained 11,857 characters and the Vault response contained 8,314, with the same six materials. Browser navigation to the JSON endpoint took 1.13–1.41 s for the projected response and 1.18 s for one full response, so those separate API samples establish the size reduction but do not isolate an API latency improvement.

On staging, the representative live resource/version join ran in 5.85 ms plus planning with existing indexes. Cumulative statement statistics showed membership averaging 32.33 ms with a 1.42 s maximum, Daily Focus averaging 8.81 ms with a 625 ms maximum, and XP averaging 7.19 ms with a 452 ms maximum. Those maxima are observations from cumulative database statistics. Fresh auth and membership work, concurrent Dashboard background requests, and the wait between HTML and catalog rendering are the remaining latency targets. No new index was justified.

The isolated cache test confirmed that a synthetic professor PDF appeared after publishing, reflected an admin rename and download revocation on the next read, then disappeared after archival. Its protected preview was denied after archival. Both views returned the same authorized material fields. The joined version record is server-side only.

## Concurrent browsing rehearsal

Run `node tests/learning/study-local.mjs --performance-capacity` with the isolated Supabase fixture running. This uses 30 synthetic accounts, a warmed local Next.js development server and the same database in both variants. Every simulated student starts three authenticated reads together, comprising a catalog request, Daily Focus and XP. One third use Dashboard and two thirds use Vault. The two variants run in alternating order twice per size. This is a synchronized burst, with no proxy traffic to Production and no AI, upload or payment activity.

| Active students | HTTP calls per wave | Catalog p95, full response | Catalog p95, projected Vault |
|---:|---:|---:|---:|
| 5 | 15 | 1.24–1.38 s | 1.07–1.16 s |
| 15 | 45 | 3.51–3.79 s | 3.93–3.97 s |
| 30 | 90 | 6.47–7.24 s | 4.76–5.41 s |

All 600 measured requests returned HTTP 200. An initial attempt to provision several fixture accounts in parallel hit a local database deadlock while approving a profile. Sequential setup let the existing-account browsing scenario run. Concurrent new sign-ins remain a separate open check.

For 300 registered students, 30 simultaneous browsers is a modeled 10% burst. The 30-account result supports a small staggered pilot, with multi-second tail latency still possible for synchronized arrivals. As an idle-background estimate, 30 visible Dashboard tabs can produce up to about 4.5 periodic reads per second from session checks, inbox, announcements and exam refreshes before any navigation or feature work. Real hosted capacity and 60-student exam bursts remain unverified. The staging speed audit used no paid service or Production rollout.
