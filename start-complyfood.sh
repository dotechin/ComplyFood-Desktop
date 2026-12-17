#!/usr/bin/env bash
set -euo pipefail

# Start ComplyFood on this PC: local database, API, and web app.
# The first run creates local settings and a random login secret.
# Press Ctrl+C to stop everything.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

CONFIG_DIR="${COMPLYFOOD_CONFIG_DIR:-$HOME/.config/complyfood}"
DATA_DIR="${COMPLYFOOD_DATA_DIR:-$HOME/.local/share/complyfood}"
SETTINGS_FILE="$CONFIG_DIR/complyfood.env"
LOG_DIR="$DATA_DIR/logs"
APP_URL="http://localhost:3000"
API_URL="http://127.0.0.1:4000"

say() { printf '%s\n' "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

case "${1:-}" in
  -h|--help)
    say "Usage: ./start-complyfood.sh"
    say "Starts ComplyFood on this PC and opens $APP_URL"
    exit 0
    ;;
  "") ;;
  *) fail "Unknown option: $1. Use --help for help." ;;
esac

API_PID=""
WEB_PID=""
cleanup() {
  trap - EXIT INT TERM
  [ -n "$WEB_PID" ] && kill "$WEB_PID" 2>/dev/null || true
  [ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# 1. Check the tools ComplyFood needs.
command -v node >/dev/null 2>&1 || fail "Node.js is not installed. Install Node.js 20 or newer from https://nodejs.org, then run this script again."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || fail "Node.js 20 or newer is needed. Found $(node -v)."
command -v pnpm >/dev/null 2>&1 || fail "pnpm is not installed. Run: npm install -g pnpm@9"
command -v curl >/dev/null 2>&1 || fail "curl is not installed. Install it with: sudo apt install curl"

# Check that the ports are free before doing any work.
port_in_use() { (exec 3<>"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1; }
if port_in_use 4000; then
  fail "Port 4000 is already in use. Another program is using it. Close that program, then run this script again."
fi
if port_in_use 3000; then
  fail "Port 3000 is already in use. Another program is using it. Close that program, then run this script again."
fi

# 2. Create the local settings file on first run.
mkdir -p "$CONFIG_DIR" "$DATA_DIR" "$LOG_DIR"
if [ ! -f "$SETTINGS_FILE" ]; then
  SECRET_ONE="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')"
  SECRET_TWO="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')"
  (
    umask 077
    cat > "$SETTINGS_FILE" <<EOF
# ComplyFood local settings. Created automatically on first start.
# Keep this file private.
DATABASE_URL="postgres://complyfood:complyfood_local@127.0.0.1:5432/complyfood"
JWT_SECRET="$SECRET_ONE"
PASSWORD_RESET_TOKEN_SALT="$SECRET_TWO"
JWT_EXPIRES_IN="7d"
WEB_URL="$APP_URL"
STORAGE_DRIVER="local"
DOCUMENTS_DIR="$DATA_DIR/documents"
NEXT_PUBLIC_API_URL="$API_URL"
AUTO_MIGRATE="true"
EOF
  )
  say "Created local settings: $SETTINGS_FILE"
fi
chmod 600 "$SETTINGS_FILE" 2>/dev/null || true
chmod 700 "$CONFIG_DIR" 2>/dev/null || true

set -a
. "$SETTINGS_FILE"
set +a
export COMPLYFOOD_CONFIG_DIR="$CONFIG_DIR"
export COMPLYFOOD_DATA_DIR="$DATA_DIR"
export COMPLYFOOD_ROOT_DIR="$ROOT_DIR"

# Safe defaults in case a settings file is missing a value.
: "${DATABASE_URL:=postgres://complyfood:complyfood_local@127.0.0.1:5432/complyfood}"
: "${STORAGE_DRIVER:=local}"
: "${DOCUMENTS_DIR:=$DATA_DIR/documents}"
: "${AUTO_MIGRATE:=true}"
: "${NEXT_PUBLIC_API_URL:=$API_URL}"
export DATABASE_URL STORAGE_DRIVER DOCUMENTS_DIR AUTO_MIGRATE NEXT_PUBLIC_API_URL
mkdir -p "$DOCUMENTS_DIR" "$LOG_DIR"

# 3. Install packages if needed, then build the app.
if [ ! -d node_modules ]; then
  say "Installing packages (first start only)..."
  pnpm install --frozen-lockfile
fi

TURBO_CACHE_DIR="${TURBO_CACHE_DIR:-$DATA_DIR/cache/turbo}"
export TURBO_CACHE_DIR
mkdir -p "$TURBO_CACHE_DIR"
say "Preparing ComplyFood..."
say "The first start can take a few minutes. Please wait."
if ! NEXT_PUBLIC_API_URL="$NEXT_PUBLIC_API_URL" pnpm build 2>&1 | tee "$LOG_DIR/build.log"; then
  fail "The build failed. Full log: $LOG_DIR/build.log"
fi
say "Build done."

# 4. Start the local database if it is not reachable.
db_reachable() {
  ( cd "$ROOT_DIR/apps/api" && node -e '
const { Client } = require("pg");
const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2000 });
client.connect().then(() => client.end()).then(() => process.exit(0)).catch(() => process.exit(1));
' >/dev/null 2>&1 )
}

if ! db_reachable; then
  if command -v docker >/dev/null 2>&1; then
    if ! docker info >/dev/null 2>&1; then
      fail "Docker is installed but not running. Start Docker, then run this script again."
    fi
    if docker compose version >/dev/null 2>&1; then
      DC=(docker compose)
    elif command -v docker-compose >/dev/null 2>&1; then
      DC=(docker-compose)
    else
      fail "Docker Compose is not installed. Install it, then run this script again."
    fi
    say "Starting the local database..."
    "${DC[@]}" -f infra/docker-compose.local.yml up -d postgres || fail "Could not start the local database with Docker. Read the message above, then try again."
    for _ in $(seq 1 60); do
      db_reachable && break
      sleep 1
    done
  else
    fail "ComplyFood needs a local database. Install Docker (with Docker Compose) and run this script again, or install PostgreSQL and set DATABASE_URL in $SETTINGS_FILE."
  fi
fi
db_reachable || fail "Cannot connect to the database. Check that Docker (or your PostgreSQL server) is running, then run this script again. Settings: $SETTINGS_FILE"

# Finish a restore requested from the app before the API opens the database.
if [ -f "$DATA_DIR/restore/pending/manifest.json" ]; then
  say "Finishing the data restore..."
  node scripts/apply-pending-restore.mjs || fail "Could not finish the restore. See the message above, then try again."
fi

# 5. Prepare the built web files, then start the API and the web app.
rm -rf apps/web/.next/standalone/apps/web/.next/static
cp -r apps/web/.next/static apps/web/.next/standalone/apps/web/.next/static
if [ -d apps/web/public ]; then
  cp -r apps/web/public apps/web/.next/standalone/apps/web/public
fi

say "Updating the database and starting the API..."
( cd apps/api && exec env PORT=4000 AUTO_MIGRATE="$AUTO_MIGRATE" node dist/main ) >> "$LOG_DIR/api.log" 2>&1 &
API_PID=$!

API_OK=false
for _ in $(seq 1 90); do
  kill -0 "$API_PID" 2>/dev/null || break
  if curl -s -o /dev/null --max-time 2 "$API_URL/api/v1/auth/me"; then
    API_OK=true
    break
  fi
  sleep 1
done
if [ "$API_OK" != true ]; then
  tail -n 30 "$LOG_DIR/api.log" || true
  fail "The API did not start. See the log: $LOG_DIR/api.log"
fi

say "Starting the web app..."
( cd apps/web/.next/standalone && exec env PORT=3000 HOSTNAME=127.0.0.1 NEXT_PUBLIC_API_URL="$NEXT_PUBLIC_API_URL" node apps/web/server.js ) >> "$LOG_DIR/web.log" 2>&1 &
WEB_PID=$!

WEB_OK=false
for _ in $(seq 1 60); do
  kill -0 "$WEB_PID" 2>/dev/null || break
  if curl -s -o /dev/null --max-time 2 "$APP_URL/login"; then
    WEB_OK=true
    break
  fi
  sleep 1
done
if [ "$WEB_OK" != true ]; then
  tail -n 30 "$LOG_DIR/web.log" || true
  fail "The web app did not start. See the log: $LOG_DIR/web.log"
fi

if [ "${COMPLYFOOD_NO_BROWSER:-}" != "1" ] && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null 2>&1; then
  ( xdg-open "$APP_URL" >/dev/null 2>&1 || true ) &
fi

say ""
say "ComplyFood is running at $APP_URL"
say "Keep this window open while you use ComplyFood."
say "Press Ctrl+C to stop."
say ""
wait "$WEB_PID"
