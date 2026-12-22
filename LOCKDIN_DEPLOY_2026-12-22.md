# Deploy: Lockie teacher, saved cards, orange refresh

Source: pull request 2, branch `claude/happy-cori-l6hy7y`, into `master`.
Target: Oracle VM, `/var/www/lockdin`, `https://tapmi-lockd.in`, Production Supabase `cbspfkhtjigovxjhfrst`.

**The server deploys `master`.** `antigravity/final-launch` is older (4 December) and must not be deployed or merged, even though `AGENTS.md` still names it as authoritative.

Payments stay switched off. Do not change payment settings, keys or code.
Never print secret values from `.env.local`.

## 1. Before touching anything
1. Confirm a recent Production database backup exists. Stop if there is none.
2. On the VM, record the current commit: `git -C /var/www/lockdin rev-parse HEAD`. This is the rollback point.
3. `git -C /var/www/lockdin status --short` must show no edited tracked files. Stop and report if it does.

## 2. Database (Production SQL Editor, before the merge)
Do not use `supabase db push` or `migration repair`. The site that is live now keeps working after these updates.

1. Run `supabase/checks/production_schema_check.sql`. It only reads. Keep the result.
2. Expected before the updates:
   - `student_study_cards` and `guide_lesson_cache` missing
   - `consume_feature_entitlement` and `consume_feature_entitlement_v2` different
   - `ai_openai_reserve` and `ai_openai_student_usage` different
3. **Anything else in the list:** stop and report it to the owner before going on. It means an earlier migration was skipped or a function was edited by hand.
   - **Never run `20261212000000_study_companion_output_limits.sql` at this point.** `20261227000001` replaces the same function, and running the older file later brings the old caps back.
4. Run the whole of `supabase/migrations/20261226000001_study_cards_and_lesson_cache.sql`.
5. Run the whole of `supabase/migrations/20261226000002_fix_feature_entitlement.sql`.
6. Run the whole of `supabase/migrations/20261227000001_one_ai_limit_per_student.sql`.
7. Run the check again. **It must return no rows.**
8. `select settings->'paidControls' from ai_gateway_config;` must show only `premiumInr`. The owner wants 15; report any other number.

The two `20261226` files are safe to run twice. Run `20261227000001` once: a second run clears any daily limits Admin has set since. Merge and deploy straight after it, because the old admin page for AI budgets does not understand the new setting.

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

Leave the database updates in place; the older site works with them.
