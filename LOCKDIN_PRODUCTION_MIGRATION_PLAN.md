# Production Migration Plan — Not Approved for Execution

**Decision:** Production remains No-Go. This is a planning record only.

- Known prior read-only baseline: Production ledger has 11 rows; repository had 33 migration files. This branch now has 34 because the Study Room timer migration was added. Staging has timestamp/name drift and a combined migration record. Counts alone do not establish equivalent SQL.
- Known Production compatibility gaps include the missing `membership_for_student`, `profiles.academic_semester_id`, `syllabus_revisions.document_id`, and newer Community, Battle, Rescue, Tasks/Notifications and AI objects. Do not infer that every pending migration can be applied unchanged.
- The new Study Room timer migration is `20261125120000_study_room_authoritative_timer.sql`; it is a new Staging/Production schema dependency and has not been applied anywhere.
- Required before any Production approval: exact SQL/dependency reconciliation, isolated PostgreSQL 17 fresh-install and Production-baseline rehearsal, independent verified backup/restore, operator review of lock/time impact, maintenance/rollback window and separate explicit approval.
- Do not use `--include-all`, migration repair/reverted status, direct SQL, or touch existing Production Storage objects.
