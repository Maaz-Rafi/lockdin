# LOCKD.IN Community Realtime Fix

**Snapshot:** 25 November 2026 · branch `antigravity/final-launch` · local source based on `6f107aa927b2bb304380ee94c91a15465b531467`.

## Result

- Private Community topics remain private and set the authenticated Supabase JWT before subscription.
- The shared Realtime hook now exposes connecting, connected, reconnecting and unavailable states; token refresh updates Realtime auth, and broadcast/error states trigger a server-backed refresh.
- The discussion API remains the source of truth. Existing history polling, focus/online refresh, request-ID deduplication, ownership, moderation and rate-limit checks remain active.
- No hosted Community two-account test was possible. The only local integration script points directly at the prohibited `chapter-supabase` Docker container. No hosted data was changed.

## Verification

TypeScript, ESLint, production build and learning unit suite passed (85/85). This is not a two-account Realtime pass. See `LOCKDIN_TWO_ACCOUNT_REALTIME_TEST_REPORT.md`.
