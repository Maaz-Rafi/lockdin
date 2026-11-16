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

## Remaining measurement

Repeat signed-in desktop and throttled mobile timings with the authorized staging accounts after completing the new Preview's Google sign-in check. Record Dashboard render time, subject and chapter navigation, private preview transfers, whole-route JavaScript, and a bounded synthetic concurrency run. The signed-in browser timing session was unavailable during this verification. No paid infrastructure or Production rollout was used.
