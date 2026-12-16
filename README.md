# ComplyFood Desktop

This repository is the new home for the ComplyFood PC app. The goal is a
low-cost app that runs on one PC (Linux Mint first), works online and offline,
and can make encrypted online backups.

The earlier web version is kept as a read-only archive:
<https://github.com/dotechin/ComplyFood>

Current state: step 2 of the migration plan (single-PC mode, in progress).

## Run on one PC (Linux)

To run ComplyFood on one PC with no cloud services:

1. Install Node.js 20 or newer, pnpm 9 (`npm install -g pnpm@9`), and either Docker with Docker Compose or a local PostgreSQL server.
2. In this folder, run:

```bash
./start-complyfood.sh
```

The first start does this for you:

- Creates local settings in `~/.config/complyfood/complyfood.env` (random login secret, local database address, local document folder).
- Starts a local PostgreSQL database in Docker if none is reachable at `DATABASE_URL`.
- Builds the app, updates the database automatically, starts the API and web app, and opens <http://localhost:3000>.

Uploaded documents stay in `~/.local/share/complyfood/documents`. Logs are in `~/.local/share/complyfood/logs`. Keep the terminal window open while you use the app; press Ctrl+C to stop it. After a `git pull`, run `./start-complyfood.sh` again to rebuild and run new database updates.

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
| Development and deployment | pnpm workspaces, Docker Compose |

## Local Deployment

### Requirements

- Git
- Docker Engine/Desktop with Docker Compose

Run commands from the repository root. To update and start the local staging stack:

```bash
git pull
bash scripts/staging-up.sh
```

The staging stack builds the web and API images, starts PostgreSQL, runs database migrations, and stores uploaded files in a local Docker volume. The default configuration is intended for local use; it includes development credentials and must not be exposed to the public internet.

When the stack is ready:

- Web app: <http://localhost:3100>
- API: <http://localhost:4100/api/v1>

Optional local deployment commands:

```bash
bash scripts/staging-up.sh --seed  # load demo data
bash scripts/staging-down.sh       # stop the stack and preserve data
bash scripts/staging-down.sh --volumes  # stop the stack and delete its data
```

The seed option provides demo accounts `admin@demo.com` and `staff@demo.com`, both with password `password123`. Do not use these credentials outside a local environment. To override staging defaults, create `.env.staging` in the repository root; see `infra/docker-compose.staging.yml` for the supported variables.

To update and start the full local stack instead, copy `.env.example` to `.env` and set the required backend values, then run:

```bash
./scripts/update-local.sh
```

This command runs `git pull --ff-only`, then rebuilds and starts the API and web app with the production and Tailscale Compose configuration. It preserves existing data volumes. The web app is available at <http://localhost:3100> and the API at <http://localhost:4000/api/v1>.

## Development

Install workspace dependencies with pnpm 9 or later and Node.js 20 or later:

```bash
pnpm install
pnpm dev
```

The development services use the root `infra/docker-compose.yml` configuration; consult that file and `docs/operations/deployment.md` for the required environment and service setup.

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
infra/       Docker and deployment configuration
scripts/     Local staging and database scripts
tests/       Integration and end-to-end test documentation
```

## Project Status

ComplyFood is a working MVP foundation. Core workflows include authentication, organization setup, daily logs, checklists, overrides, reports, documents, reminders, automation, and HACCP manual workflows. Release readiness still depends on completing staging validation, performance evidence, and beta onboarding.

## PDF and Documents

The Documents feature stores organization files, supports viewing and downloading PDFs, and extracts text from supported PDFs asynchronously. Scanned/image-only PDFs do not currently receive OCR. The PDF API details and limits are implementation-specific and are maintained alongside the document service and tests rather than as a standalone README section.

For operational and product details, see [`docs/`](docs/), especially [`docs/operations/deployment.md`](docs/operations/deployment.md), [`docs/operations/user-guide.md`](docs/operations/user-guide.md), and [`docs/operations/supermode-daily-checks.md`](docs/operations/supermode-daily-checks.md).
