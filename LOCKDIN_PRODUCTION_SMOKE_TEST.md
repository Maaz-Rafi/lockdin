# Production Smoke Test — Run Only After Separate Release Approval

This is a checklist, not evidence that Production was tested. No Production request or mutation was made.

1. Confirm deployed SHA, canonical domain, Ready status and rollback target.
2. Check homepage, Google sign-in, pending-student denial, approved-student dashboard and admin-only route denial.
3. Verify Subjects, Notes Vault private document viewing, progress, tasks, notifications and calendar.
4. Verify Community membership, private channel denial and moderation; Study Room invite/capacity/shared timer; Battle two-player result and once-only XP.
5. Check Rescue schedule/content, worker heartbeat and retry path.
6. Confirm AI generation and payment checkout remain disabled unless separate approvals say otherwise.
7. Check logs/alerts and stop on any access-control, data-integrity, payment or availability anomaly. Use dedicated authorized test accounts only; do not create production student records.
