# LOCKD.IN Battle Arena Realtime Review

**Snapshot:** 25 November 2026 · branch `antigravity/final-launch`.

Battle Arena already uses private `battle:lobby` and `battle:<room-id>` signals, authenticated clients, server-backed state refresh, and a 2.5-second in-match polling fallback. The shared hook now exposes subscription and recovery states and refreshes the Realtime JWT when the session token changes. Match creation, reviewed-question preparation, answers, scores and XP remain server/database-controlled; no membership or question gate was bypassed.

**Acceptance:** local static/unit checks and build pass. A full two-player match, stored result, winner and once-only XP have **not** been executed in this environment. Do not treat this as Battle Arena integration PASS. The protected Preview needs authorized test accounts and an active approved QA entitlement.
