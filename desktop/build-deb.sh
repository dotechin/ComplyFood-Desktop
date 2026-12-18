#!/usr/bin/env bash
set -euo pipefail

# Build the ComplyFood Linux desktop package (.deb) for 64-bit Linux Mint 22.3 / Ubuntu 24.04.
# Needs: Node.js 20 or newer, pnpm 9, and internet access on the build PC
# (the build downloads Electron and the PostgreSQL files).
# Output: desktop/release/complyfood-desktop_<version>_amd64.deb

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

say() { printf '%s\n' "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

command -v node >/dev/null 2>&1 || fail "Node.js is not installed. Install Node.js 20 or newer, then try again."
command -v pnpm >/dev/null 2>&1 || fail "pnpm is not installed. Run: npm install -g pnpm@9"
command -v dpkg-deb >/dev/null 2>&1 || fail "dpkg-deb is not installed. This script needs a Debian-based Linux system (Linux Mint or Ubuntu)."
[ "$(uname -m)" = "x86_64" ] || fail "This script builds the 64-bit (amd64) package only."

STAGE="desktop/runtime-stage"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

say "1/5 Installing packages..."
pnpm install --frozen-lockfile

say "2/5 Building the API and the web app..."
NEXT_PUBLIC_API_URL="http://127.0.0.1:4000" pnpm build

say "3/5 Collecting the app files..."
rm -rf "$STAGE"
mkdir -p "$STAGE" "$STAGE/web" "$STAGE/scripts" "$STAGE/infra"

# API with its production packages only (pnpm deploy makes a self-contained copy).
# Deploy to a temporary folder first (pnpm deploy needs a new folder), then copy it in.
pnpm --filter @complyfood/api deploy --prod "$TMP_DIR/api" >/dev/null
rm -rf "$TMP_DIR/api/src" "$TMP_DIR/api/test" "$TMP_DIR/api/nest-cli.json" "$TMP_DIR/api/tsconfig.json"
cp -r "$TMP_DIR/api" "$STAGE/api"

# Web app (Next.js standalone build) with the static files and public files.
cp -r apps/web/.next/standalone/. "$STAGE/web/"
mkdir -p "$STAGE/web/apps/web/.next"
cp -r apps/web/.next/static "$STAGE/web/apps/web/.next/static"
if [ -d apps/web/public ]; then
  cp -r apps/web/public "$STAGE/web/apps/web/public"
fi

# Helper scripts used for backup, restore, and the first data copy from Docker.
cp scripts/pg-tool.mjs scripts/apply-pending-restore.mjs "$STAGE/scripts/"
cp infra/docker-compose.local.yml "$STAGE/infra/"

say "4/5 Collecting the database files (PostgreSQL 16)..."
PG_DEB_DIR="${COMPLYFOOD_PG_DEB_DIR:-$TMP_DIR/pg-debs}"
if [ -z "${COMPLYFOOD_PG_DEB_DIR:-}" ]; then
  mkdir -p "$PG_DEB_DIR"
  if ! ( cd "$PG_DEB_DIR" && { apt-get download postgresql-16 postgresql-client-16 >/dev/null 2>&1 || apt download postgresql-16 postgresql-client-16 >/dev/null; } ); then
    fail "Could not download the PostgreSQL packages (postgresql-16, postgresql-client-16). Check your internet connection, then try again."
  fi
fi
mkdir -p "$STAGE/pg"
shopt -s nullglob
PG_DEBS=("$PG_DEB_DIR"/postgresql-16_*.deb "$PG_DEB_DIR"/postgresql-client-16_*.deb)
shopt -u nullglob
[ "${#PG_DEBS[@]}" -gt 0 ] || fail "No PostgreSQL packages found in $PG_DEB_DIR."
for file in "${PG_DEBS[@]}"; do
  dpkg-deb -x "$file" "$STAGE/pg"
done
# Remove files that ComplyFood does not need, to keep the package smaller.
rm -rf "$STAGE/pg/usr/share/doc" "$STAGE/pg/usr/share/man" "$STAGE/pg/usr/share/lintian" \
  "$STAGE/pg/usr/share/postgresql/16/man" "$STAGE/pg/etc" "$STAGE/pg/var" "$STAGE/pg/usr/include"
[ -x "$STAGE/pg/usr/lib/postgresql/16/bin/postgres" ] || fail "The PostgreSQL files were not collected correctly."
[ -x "$STAGE/pg/usr/lib/postgresql/16/bin/psql" ] || fail "The PostgreSQL client files were not collected correctly."

say "5/5 Building the .deb package..."
say "The first build downloads Electron (about 100 MB). This can take some minutes."
( cd desktop && pnpm install --frozen-lockfile && pnpm exec electron-builder --linux deb )

say ""
say "Done. The package is in desktop/release/:"
shopt -s nullglob
for file in desktop/release/*.deb; do
  ls -lh "$file"
done
shopt -u nullglob
say "Install it with: sudo apt install ./desktop/release/complyfood-desktop_*_amd64.deb"
