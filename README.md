# ComplyFood Desktop

This repository is the new home for the ComplyFood PC app. The goal is a
low-cost app that runs on one PC (Linux Mint first), works online and offline,
and can make encrypted online backups.

The earlier web version is kept as a read-only archive:
<https://github.com/dotechin/ComplyFood>

Current state: step 2 of the migration plan is complete (single-PC mode; the offline check passed). Step 3 (encrypted Google Drive backup) is done; the restore was tested in a clean folder. A Simple HACCP mode for small bars and caffetterias is added; see [`docs/operations/simple-haccp.md`](docs/operations/simple-haccp.md). Step 4 (Linux desktop app) is added: see [`docs/operations/desktop-app.md`](docs/operations/desktop-app.md).

## Desktop app (Linux Mint)

To use ComplyFood like a normal program (double-click an icon, a window opens, no terminal), build and install the `.deb` package:

```bash
./desktop/build-deb.sh
sudo apt install ./desktop/release/complyfood-desktop_*_amd64.deb
```

The build needs Node.js, pnpm 9, and internet access. The package contains the app, PostgreSQL 16, and the desktop shell, so the user does not install Node.js, pnpm, or PostgreSQL. Data stays in `~/.local/share/complyfood`. Full steps (build, install, upgrade, uninstall, check list): [`docs/operations/desktop-app.md`](docs/operations/desktop-app.md).

See [`docs/operations/google-drive-backup.md`](docs/operations/google-drive-backup.md) for backup and restore, and [`docs/operations/simple-haccp.md`](docs/operations/simple-haccp.md) for Simple HACCP.

## Run on one PC (Linux, terminal start)

For the desktop app, see [Desktop app (Linux Mint)](#desktop-app-linux-mint). To run ComplyFood from a terminal with no cloud services:

1. Install Node.js 20 or newer, pnpm 9 (`npm install -g pnpm@9`), and either Docker with Docker Compose or a local PostgreSQL server.
2. In this folder, run:

```bash
./start-complyfood.sh
```

The first start does this for you:

- Creates local settings in `~/.config/complyfood/complyfood.env` (random login secret, local database address, local document folder).
- Starts a local PostgreSQL database in Docker if none is reachable at `DATABASE_URL`.
- Builds the app, updates the database automatically, starts the API and web app, and opens <http://localhost:3000>.

Uploaded documents stay in `~/.local/share/complyfood/documents`. Logs are in `~/.local/share/complyfood/logs`. Keep the terminal window open while you use the app; press Ctrl+C to stop it. After a `git pull`, run `./start-complyfood.sh` again to rebuild and run new database updates. Encrypted backup to Google Drive is explained in [`docs/operations/google-drive-backup.md`](docs/operations/google-drive-backup.md).

To use your own PostgreSQL server instead of Docker, set `DATABASE_URL` in `~/.config/complyfood/complyfood.env`.

---

# ComplyFood

ComplyFood is a web-based HACCP compliance platform for food businesses. It helps teams manage daily operational checks, maintain an auditable record of compliance activity, and prepare reports.

## Features

- Daily logs for temperature, cleaning, receiving, and incidents
- Server-scheduled daily checks with actual-reading confirmation and organization-scoped demo isolation
- Reusable checklists, reminders, and automation presets
- Role-based access, audit history, and documented overrides
- Compliance reports and organization document storage
- PDF upload, preview, download, and asynchronous text extraction

## Technology

| Layer | Technology |
| --- | --- |
| Web | Next.js, TypeScript, Tailwind CSS |
| API | NestJS, Node.js |
| Database | PostgreSQL |
| Storage | Local filesystem or S3-compatible storage |
| Build and tools | pnpm workspaces, Turborepo, Docker (local database) |

## Development

Install workspace dependencies with pnpm 9 or later and Node.js 20 or later:

```bash
pnpm install
pnpm dev
```

`pnpm dev` needs a PostgreSQL database. Set `DATABASE_URL` in `.env` (see `.env.example`). You can use the local database started by `./start-complyfood.sh`: address `127.0.0.1:5432`, user and database `complyfood`, password `complyfood_local`.

Useful workspace checks:

```bash
pnpm lint
pnpm build
pnpm test
pnpm test:e2e
```

CI runs install, lint, build, and test workflows. Web tests can be run independently with `pnpm --filter @complyfood/web run test`; API tests with `pnpm --filter @complyfood/api run test`.

## Repository Layout

```text
apps/
  api/       NestJS API and database migrations
  web/       Next.js web application
packages/
  config/    Shared configuration
  shared/    Shared types and utilities
  ui/        Shared UI components
docs/        Product, architecture, user, and operations documentation
infra/       Local Docker database configuration
scripts/     Local setup and database scripts
tests/       Integration and end-to-end test documentation
```

## Project Status

ComplyFood is a working MVP foundation. Core workflows include authentication, organization setup, daily logs, checklists, overrides, reports, documents, reminders, automation, and HACCP manual workflows. The app runs on one PC with a local database and a local document folder.

## PDF and Documents

The Documents feature stores organization files, supports viewing and downloading PDFs, and extracts text from supported PDFs asynchronously. Scanned/image-only PDFs do not currently receive OCR. The PDF API details and limits are implementation-specific and are maintained alongside the document service and tests rather than as a standalone README section.

For operational and product details, see [`docs/`](docs/), especially [`docs/operations/user-guide.md`](docs/operations/user-guide.md), and [`docs/operations/supermode-daily-checks.md`](docs/operations/supermode-daily-checks.md).
