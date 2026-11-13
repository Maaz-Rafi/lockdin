# Student updates operations

## Notification Management

Open **Admin Control Center → Notification Management**. Choose an audience, write the title and message, and save a draft, send immediately, or schedule in India time. Scheduled delivery runs every minute in Supabase Cron. The job `lockdin-announcement-delivery` resolves the audience when it sends and retries temporary failures. Archived or expired announcements leave the inbox and announcement surfaces. Public homepage announcements require the all-student audience and an explicit public checkbox.

The inbox uses private Supabase Realtime notifications and refreshes when the tab regains focus. Community replies and mentions use the existing preferences, mute, and membership rules. The notification sends only an invalidation signal over Realtime. In-app notices use the authorized inbox endpoint for display.

## Ranked Battle Arena

Open **Admin Control Center → AI Questions** to prepare or review drafts. Check the question, correct answer, explanation, and evidence excerpt before approval. A match needs 5, 10, or 15 approved questions in its selected scope. Generation uses the existing Gemini setup. Provider or quota errors leave the bank unchanged and can be retried. The `lockdin-battle-close` Cron job closes expired rooms and finalizes matches whose players have disconnected. Match points stay in the match history.

## Private sources

Study Companion groups notes and documents under **My Sources**. Approved owners can delete their private files and notes even after a subscription ends. Deletion revokes access and removes the document index in the same database transaction. Start the existing private-document worker to retry physical cleanup after outstanding upload leases expire. The worker uses its environment's existing private credential. [Document worker setup](./managed-learning.md)

The confirmed demo notice, battle, and question-bank views now use saved data. The remaining demo references are the Rescue Kit panels and their dashboard/search entries. They are outside these four updates.

## Staging

Apply both feature migrations to the verified staging database. Verify the two named Cron jobs and their recent runs in Supabase. Use a Vercel Preview connected to the staging Supabase URL and keys. Gemini generation, real Google sign-in, administrator sign-in, and document processing use their respective staging-only settings and credentials.

The focused local integration command is `node tests/learning/study-local.mjs --updates`. It runs against the disposable Supabase stack with synthetic accounts and a Gemini fixture. Use `npx playwright test --output test-results/playwright` to keep browser output separate from local Supabase fixtures.
