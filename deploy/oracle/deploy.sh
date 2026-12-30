#!/usr/bin/env bash
# Puts the newest master online. The new version is made ready in a separate folder first, so students keep using
# the old one until the last moment. If the new one does not start, the old one comes back by itself.
set -euo pipefail

APP_DIR="${LOCKDIN_APP_DIR:-/var/www/lockdin}"
STAGE="$APP_DIR/.deploy"
SITE="${LOCKDIN_LOCAL_URL:-http://127.0.0.1:3000}"
BUILDS="${LOCKDIN_BUILDS_URL:-https://github.com/Maaz-Rafi/lockdin/releases/download/site-build}"
# How long to wait for GitHub to finish building, in seconds.
WAIT="${LOCKDIN_BUILD_WAIT:-900}"

say() { echo "==> $*"; }

load_settings() {
  if [ ! -f .env.local ]; then
    echo "ERROR: $APP_DIR/.env.local is missing. Copy your Production env variables from Vercel (including VERCEL_ENV=production) first."
    exit 1
  fi
  sed -i '1s/^\xEF\xBB\xBF//' .env.local
  if grep -q $'\r' .env.local; then sed -i 's/\r$//' .env.local; fi
  chmod 600 .env.local
  set -a
  # shellcheck disable=SC1091
  . ./.env.local
  set +a
  export VERCEL_ENV="${VERCEL_ENV:-production}"
}

lock_of() { git show "$1:package-lock.json" | sha256sum | cut -d' ' -f1; }

start_site() {
  # 9 is the lock of this update. pm2 keeps running afterwards and must not hold on to it.
  pm2 delete lockdin-web lockdin-worker >/dev/null 2>&1 9>&- || true
  pm2 start deploy/oracle/ecosystem.config.cjs 9>&-
}

# The page answers and its design file is there. A page without its design is what a half-made build looks like.
healthy() {
  local page style
  page="$(curl -fsS --retry 30 --retry-delay 1 --retry-all-errors --max-time 20 "$SITE/login")" || return 1
  style="$(grep -o '/_next/static/css/[^"?]*\.css' <<<"$page" | head -n 1)" || return 1
  curl -fsS --max-time 20 -o /dev/null "$SITE$style"
}

# A finished build from GitHub: a few megabytes to download instead of more than an hour of building.
download_build() {
  git cat-file -e "$1:.github/workflows/build-site.yml" 2>/dev/null || return 1
  local until=$((SECONDS + WAIT)) told=0
  until curl -fsL --connect-timeout 15 --max-time 300 -o "$STAGE/site.tar.gz" "$BUILDS/site-$1.tar.gz"; do
    [ "$SECONDS" -lt "$until" ] || { echo "GitHub has no finished build for this version."; return 1; }
    [ "$told" = 1 ] || { echo "GitHub is still building this version. That takes about 5 minutes. Waiting..."; told=1; }
    sleep 10
  done
  mkdir "$STAGE/next" && tar --no-same-owner -xzf "$STAGE/site.tar.gz" -C "$STAGE/next" || return 1
  git show "$1:deploy/oracle/fill-build.mjs" >"$STAGE/fill-build.mjs"
  node "$STAGE/fill-build.mjs" fill "$STAGE/next"
}

# Only when GitHub could not help. Slow on this server, but the live site stays up meanwhile.
build_here() {
  say "Building here instead, in a separate folder. This can take over an hour, and the site stays online..."
  rm -rf -- "$STAGE/next"
  git worktree prune
  git worktree add --force --detach "$STAGE/source" "$1" >/dev/null
  ln -s "$2" "$STAGE/source/node_modules"
  (cd "$STAGE/source" && NODE_OPTIONS="--max-old-space-size=1536" nice -n 19 node node_modules/next/dist/bin/next build --webpack)
  mv "$STAGE/source/.next" "$STAGE/next"
  git worktree remove --force "$STAGE/source"
}

main() {
  cd "$APP_DIR"
  mkdir -p "$STAGE"
  exec 9>"$STAGE/lock"
  flock -n 9 || { echo "ERROR: another update is already running."; exit 1; }
  load_settings

  say "Looking for the newest version..."
  git fetch -q origin master
  local target before modules="$APP_DIR/node_modules"
  target="$(git rev-parse origin/master)"
  before="$(git rev-parse HEAD)"
  # This script may be older than the version it installs. The newest script knows best how to install it.
  if [ -z "${LOCKDIN_DEPLOY_NEWEST:-}" ]; then
    git show "$target:deploy/oracle/deploy.sh" >"$STAGE/deploy.sh"
    exec 9>&-
    LOCKDIN_DEPLOY_NEWEST=1 exec bash "$STAGE/deploy.sh"
  fi
  # Stops here, with nothing changed, when this folder has changes of its own that stand in the way.
  git merge-base --is-ancestor "$before" "$target" || { echo "ERROR: this folder has commits that are not on master."; exit 1; }
  [ "$(git rev-parse --abbrev-ref HEAD)" = master ] || git checkout -q master

  rm -rf -- "$STAGE/next" "$STAGE/packages" "$STAGE/source" "$STAGE/site.tar.gz"

  local lock
  lock="$(lock_of "$target")"
  if [ "$(cat node_modules/.lockdin-lock 2>/dev/null || true)" != "$lock" ]; then
    say "Installing packages in a separate folder..."
    mkdir "$STAGE/packages"
    git show "$target:package.json" >"$STAGE/packages/package.json"
    git show "$target:package-lock.json" >"$STAGE/packages/package-lock.json"
    (cd "$STAGE/packages" && nice -n 10 npm ci --no-audit --no-fund)
    echo "$lock" >"$STAGE/packages/node_modules/.lockdin-lock"
    modules="$STAGE/packages/node_modules"
  fi

  say "Checking the database..."
  git show "$target:scripts/check-preview-database.mjs" >"$STAGE/check-database.mjs"
  node "$STAGE/check-database.mjs"

  say "Getting the finished site..."
  download_build "$target" || build_here "$target" "$modules"
  [ -s "$STAGE/next/BUILD_ID" ] || { echo "ERROR: there is no finished build. The live site was not touched."; exit 1; }
  # A tab that is still open asks for files of the version it started with. They stay for two weeks.
  if [ -d .next/static ]; then
    cp -a --update=none .next/static/. "$STAGE/next/static/" 2>/dev/null || cp -an .next/static/. "$STAGE/next/static/" || true
    find "$STAGE/next/static" -type f -mtime +14 -delete
  fi

  say "Switching over..."
  git merge -q --ff-only "$target"
  rm -rf -- "$STAGE/old-next" "$STAGE/old-modules"
  [ ! -d .next ] || mv .next "$STAGE/old-next"
  mv "$STAGE/next" .next
  if [ "$modules" != "$APP_DIR/node_modules" ]; then
    [ ! -d node_modules ] || mv node_modules "$STAGE/old-modules"
    mv "$modules" node_modules
  fi
  start_site

  if ! healthy; then
    echo "ERROR: the new version did not start. Bringing the old one back..."
    pm2 logs lockdin-web --lines 30 --nostream || true
    rm -rf -- "$STAGE/failed-next"
    mv .next "$STAGE/failed-next"
    [ ! -d "$STAGE/old-next" ] || mv "$STAGE/old-next" .next
    if [ -d "$STAGE/old-modules" ]; then rm -rf node_modules; mv "$STAGE/old-modules" node_modules; fi
    git reset -q --keep "$before"
    start_site
    healthy && echo "The old version is online again." || echo "ERROR: the old version did not start either."
    pm2 save
    exit 1
  fi
  pm2 save
  pm2 status
  say "Online: $(git log -1 --format='%h %s')"

  rm -rf -- "$STAGE/old-next" "$STAGE/old-modules" "$STAGE/failed-next" "$STAGE/packages" "$STAGE/site.tar.gz"

  say "Checking the voice model for Lockie..."
  bash deploy/oracle/voice-model.sh || echo "WARNING: the voice model could not be fetched. The site works without it. Run deploy/oracle/voice-model.sh again later."
}

main "$@"
exit
