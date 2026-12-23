# Deploy: Lockie teacher, saved cards, orange refresh

Source: pull request 2, branch `claude/happy-cori-l6hy7y`, into `master`.
Target: Oracle VM, `/var/www/lockdin`, `https://tapmi-lockd.in`, Production Supabase `cbspfkhtjigovxjhfrst`.

**The server deploys `master`.** `antigravity/final-launch` is older (4 December) and must not be deployed or merged, even though `AGENTS.md` still names it as authoritative.

Payments stay switched off. Do not change payment settings, keys or code.
Never print secret values from `.env.local`.

## 1. Before touching anything
1. Record the current commit: `git -C /var/www/lockdin rev-parse HEAD`. This is the rollback point.
2. `git -C /var/www/lockdin status --short` must show no edited tracked files. Stop and report if it does.

## 2. Database (Production SQL Editor, before the merge)
Do not use `supabase db push` or `migration repair`. The site that is live now keeps working after these updates.
Production is `cbspfkhtjigovxjhfrst`. Two files in `supabase/checks/` do everything; paste each whole into a new query and run it.

**Backup.** The owner has approved this instead of a full dump. If the project has a recent Supabase backup (Database > Backups), that counts too. Otherwise STEP A below keeps a copy of everything the updates change. The updates add two tables and replace four functions and a few settings; they do not touch student data, notes or files.

1. **STEP A: `deploy_A_snapshot_and_check.sql`.** It saves the copy (schema `predeploy_20261223`), then runs the read-only check. Expected rows, and only these:
   - `student_study_cards` and `guide_lesson_cache`: missing
   - `consume_feature_entitlement`, `consume_feature_entitlement_v2`, `ai_openai_reserve`, `ai_openai_student_usage`: different

   **Anything else: stop and show the owner.** Do not run `20261212000000_study_companion_output_limits.sql`; `20261227000001` replaces the same function and running the older file later brings the old caps back.
   Running STEP A twice fails on purpose, so the saved copy is never overwritten.
2. **STEP B: `deploy_B_apply.sql`.** The three migrations in order, as one all-or-nothing batch, then a summary row. It must show `problems_found` = 0 and `ai_limit` = `{"premiumInr": 15}`. Run it once; a second run clears daily limits Admin has set since. Merge and deploy straight after it, because the old admin page for AI budgets does not understand the new setting.
3. If STEP B shows a red error, nothing was changed: show the owner and stop.

Rollback of the database, only if something is wrong after STEP B: run `deploy_ROLLBACK.sql` as one batch. It restores the functions, settings and permissions from STEP A and keeps the two new tables so saved cards are never deleted. Then redeploy the commit recorded in section 1.

## 3. Merge and deploy
1. Merge pull request 2 into `master`. The red Vercel check says "Account is blocked"; it is not about this code, and Vercel does not host this site.
2. On the VM: `cd /var/www/lockdin && git fetch origin master && git checkout master && git pull --ff-only origin master && bash deploy/oracle/deploy.sh`
3. The script installs, builds, restarts PM2 and checks `/login`. It must end with `HTTP 200`, with `lockdin-web` and `lockdin-worker` both `online`.
4. If the build fails, PM2 has not been restarted, but `.next` may be half written. Do not restart PM2; go to Rollback.

## 4. Settings in the live admin panel
1. Guide is switched on.
2. AI management > Budget policies shows one amount: the AI limit per student per month, INR 15. This is the only AI limit. There is no cap for the whole site and no limit on Lockie sessions.
3. AI management > Student usage: a limit for one student can be saved and cleared.
4. Guide console > feature gates: every daily limit is empty, which means unlimited.

## 5. Check the live site
Use a student account and an admin account, on a computer and on a phone.

1. `/`, `/login`, `/dashboard`, `/guide`, `/memory-lab`, `/watch`, `/study-companion`, `/community`, `/admin` open with no errors.
2. Guide Home > subject > chapter > **Know a bit**: rate topics, get taught every weak topic, then one quiz covering them, then a score per topic.
3. Lockie's answers are real AI answers about the chosen topic, in Gen-Z English with emojis and no Hinglish.
4. Ask for flashcards, save them, and find them in Memory Lab > My cards. A second student must not see them.
5. Refresh in the middle of a session: it continues where it stopped.
6. `pm2 logs lockdin-web --lines 100 --nostream` shows no repeating errors.

## Rollback
`cd /var/www/lockdin && git checkout <recorded commit> && set -a && . ./.env.local && set +a && export VERCEL_ENV=production && npm ci --no-audit --no-fund && NODE_OPTIONS="--max-old-space-size=1536" npm run build && pm2 restart lockdin-web --update-env`

Leave the database updates in place unless they are the problem; the older site works with them.
