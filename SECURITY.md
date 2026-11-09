# LOCKD.IN — Application Security Architecture

LOCKD.IN treats student privacy and game integrity as first-class architectural concerns.

---

## 1. Authentication vs Authorization Separation

1. **Authentication (AuthN)**: Handled via Supabase Auth using Google OAuth with PKCE flow.
2. **Authorization (AuthZ)**: A successful Google login does **NOT** grant access to course materials or ranked competition.
3. **Student Approval Gate**: New users are registered in `public.profiles` with `status = 'pending'`. Access to notes, question vaults, and live battle rooms is gated by Row Level Security (`public.is_approved(auth.uid())`).
4. **Admin Privilege Isolation**: User-editable profile metadata can never elevate roles. Admin checks evaluate server-side database roles (`public.is_admin(auth.uid())`).

---

## 2. Row Level Security (RLS) Policy Design

Every exposed PostgreSQL table has RLS enabled with granular policies:

- **Profiles**: Students can only edit their own display nickname and public visibility. The `role` and `status` columns are protected from self-mutation by database constraints and trigger functions.
- **Authoritative Question Bank**: Unrevealed questions and correct answer indexes are restricted from client-side pre-fetching. Correct answers are revealed only in the server-governed reveal phase.
- **Battle Rooms & Answers**: Submissions are immutable (`UNIQUE(room_id, question_id, user_id)`), preventing double-answering or post-deadline submissions.
- **Audit Logs**: The `admin_audit_logs` table is strictly append-only for authenticated administrator operations.

---

## 3. Anti-Cheating & Gamification Boundaries

- **Authoritative Timing**: Timers are enforced server-side. Submissions made after the 30-second window are marked unrecorded (0 points).
- **Anti-Farming XP Limits**: XP rewards from 1v1 battle matches are bounded at a maximum of 200 XP per calendar day to prevent scripted farming between collusion accounts.
- **Separation of Match Points and Profile XP**: High match scores (e.g. 1,000 points) represent in-game scores, while profile XP awards are bounded (+50 XP for a verified match win).

---

## 4. Student Data Privacy

- **No Grade Publication**: Leaderboards rank students strictly by opt-in nicknames and verified gamification points. Academic course grades and private study logs are never exposed.
- **Data Portability**: Students have the right to export all their recorded quiz answers and request account data removal under standard DPDP guidelines.

# Approval-management service key

The configured `SUPABASE_SERVICE_ROLE_KEY` is read only by the server-only approval client factory, after it independently verifies the current request has administrator access. Both approval endpoints also authenticate before calling the factory. Updates additionally require a matching request origin and accept only an approved/pending status for a student account.

The privileged client has no browser/session storage, no token refresh, and SDK debug logging disabled. Routes return explicit profile fields and sanitized errors, never the client configuration, headers, SDK error objects, or key. General SSR and browser clients use the publishable key instead.

`.env.local` and build/log artifacts are excluded from Git. Run `npm run security:approvals` after configuration changes or builds to scan public environment values, browser assets, application logs, Git-visible files, staged blobs, and reachable Git history without printing credentials. With localhost:3001 running, add `-- --live` to check public responses and anonymous approval guards. Regression tests use a synthetic key to confirm unauthorized callers never issue privileged requests and errors/logs do not disclose it.

