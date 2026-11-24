# Study Companion migration reconciliation note

**Scope:** read-only review for the Study Companion repair. No hosted database command, migration, repair, or migration-history write was run.

## Adult eligibility migration

The application repository contains `supabase/migrations/20261121120000_ai_adult_eligibility.sql`. It adds nullable `profiles.ai_age_verified_at` and an admin-recorded verification/revocation function. The gateway continues to fail closed if eligibility cannot be read or is not verified. The migration does not store a date of birth or identity document.

The migration has not been confirmed in the staging Preview. The last read-only staging audit reported that the profile column and function were absent. The last audit also found 31 recorded Preview migrations compared with 33 migration files in the launch worktree, with historical version-name differences. Therefore a normal `db push` is not a safe way to apply this one migration until the remote/local ledger has been reconciled.

## Safe next migration procedure

1. Keep the current code and AI routes fail-closed. Do not set student eligibility or provider approval flags.
2. Obtain a current read-only export of the staging migration ledger and compare every version with the local migrations and the actual schema.
3. Prepare an isolated local PostgreSQL/Supabase database from the exact launch branch and test the migration there after its prerequisites are present. Do not use the `chapter-supabase` stack as the rehearsal target.
4. If the isolated rehearsal passes, prepare a staging-only, single-migration operation and request explicit administrator approval before any staging write.
5. Recheck the staging schema and migration ledger after approval. Do not apply the migration to Production as part of this work.

## Rehearsal status

The migration SQL was inspected. It was not executed against a local database during this repair because no verified disposable database target was established, and using the existing unrelated local stack is out of scope. Static application-level eligibility tests pass, but they do not establish SQL migration or rollback behavior. No claim of migration rehearsal or full database recovery readiness is made.
