# Membership and Free Launch Verification

**Snapshot:** 25 November 2026. Hosted projects were not written.

Prior read-only Staging evidence (project `hlhjukqalaprooxxqqje`) showed approved student profiles, zero active membership entitlements and a disabled Free Launch campaign. Existing policies centralize eligibility through `membership_state`, `hub_access`/`hub_eligible`, room RPC checks and Battle RPC checks. This implementation did not alter these functions or add test IDs/entitlements.

Local membership and access unit coverage is included in the Learning suite (83 passing). Real Free Launch authorization across Community, Rooms and Battles is **not end-to-end verified**. Administrator activation of the temporary Staging QA campaign and separate authorized accounts are required. Production membership checks remain a release blocker; see the migration plan and current release decision.
