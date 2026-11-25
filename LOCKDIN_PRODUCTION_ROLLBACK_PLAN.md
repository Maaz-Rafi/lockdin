# Production Rollback Plan — Prepared, Not Rehearsed

**Status:** not release-ready; restore rehearsal and Production migration rehearsal are incomplete.

## Pre-release checkpoints

- Record exact Git SHA, Vercel environment, deployment URL/aliases, domain and last Ready Production deployment.
- Confirm Production migration ledger and database version; take an independent recovery point and prove restore before a change window.
- Preserve the four private Storage buckets and all 141 previously observed Production objects. SQL alone does not restore object bytes or provider/Auth configuration.
- Confirm the rollback owner, incident contact, maintenance period and stop/go decision in writing.

1. Record approved commit, deployment ID/URL, migration ledger and current health before release.
2. If application-only regression occurs, route traffic back to the last known Ready Production deployment; do not promote a Preview.
3. If a schema change causes a fault, stop writes to the affected feature and use the preapproved forward-repair or rehearsed restore procedure. Never run an improvised destructive rollback.
4. Preserve the private Production backup, Auth recovery steps and Storage metadata/object recovery. The existing 141 private Storage objects must be preserved.
5. Verify sign-in, RLS/ownership, reads/writes and worker health after rollback; communicate incident owner and timestamps.

No rollback was executed or rehearsed. A verified backup and isolated restore rehearsal are prerequisites. Any data restore must use the correct Production target and a reviewed procedure; never restore Production data into Staging or a developer stack.
