#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/lockdin"
cd "${APP_DIR}"

if [ ! -f .env.local ]; then
  echo "ERROR: ${APP_DIR}/.env.local is missing. Copy your Production env variables from Vercel (including VERCEL_ENV=production) first."
  exit 1
fi

sed -i '1s/^\xEF\xBB\xBF//' .env.local
tr -d '\r' < .env.local > .env.local.tmp && mv .env.local.tmp .env.local
chmod 600 .env.local

set -a
# shellcheck disable=SC1091
. ./.env.local
set +a

export VERCEL_ENV="${VERCEL_ENV:-production}"

echo "==> Pulling latest master..."
git fetch origin master
git checkout master
git pull --ff-only origin master

echo "==> Installing dependencies..."
npm ci --no-audit --no-fund

echo "==> Building Next.js production bundle..."
NODE_OPTIONS="--max-old-space-size=1536" npm run build

echo "==> Restarting PM2 with clean environment..."
pm2 delete all >/dev/null 2>&1 || true
pm2 start deploy/oracle/ecosystem.config.cjs
pm2 save

echo "==> Verifying local health..."
# The site needs a few seconds to start, so it is asked again until it answers.
curl -fsS --retry 20 --retry-delay 2 --retry-all-errors --max-time 20 -o /dev/null -w "HTTP %{http_code}\n" http://127.0.0.1:3000/login
pm2 status

echo "==> Checking the voice model for Lockie..."
bash deploy/oracle/voice-model.sh || echo "WARNING: the voice model could not be fetched. The site works without it. Run deploy/oracle/voice-model.sh again later."
