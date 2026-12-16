# Architecture Overview — ComplyFood

## English

### System overview
ComplyFood is a web-based HACCP compliance automation platform. The system follows a client-server architecture with a clear separation between the frontend application, the backend API, and the data layer. It runs on one PC with a local PostgreSQL database and a local document folder. It works offline.

---

### High-level architecture

```
┌─────────────────────────────────────────────────────┐
│                    Client (Browser)                  │
│              Next.js + TypeScript + Tailwind         │
└────────────────────────┬────────────────────────────┘
                         │ HTTPS / REST or GraphQL
┌────────────────────────▼────────────────────────────┐
│                    API Layer                          │
│            Node.js (NestJS) / FastAPI                │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐  │
│  │   Auth   │ │   Logs   │ │Automation│ │Reports │  │
│  └──────────┘ └──────────┘ └──────────┘ └────────┘  │
└───────────┬────────────────────────────┬────────────┘
            │                            │
┌───────────▼──────────┐   ┌─────────────▼───────────┐
│    PostgreSQL DB      │   │  Local Document Folder   │
└──────────────────────┘   └─────────────────────────┘
```

---

### Component breakdown

#### Frontend — `apps/web`
- Framework: **Next.js** (React, TypeScript)
- Styling: **Tailwind CSS**
- State: React Query / Zustand
- Auth: session cookies or JWT stored securely
- Key pages in the current implementation: Dashboard, Daily Logs, Reports, Settings, Checklists, Documents, Overrides, Login, Forgot Password, Reset Password

#### Backend API — `apps/api`
- Runtime: **Node.js with NestJS**
- REST API with JSON responses
- JWT-based authentication with RBAC middleware
- Modules: Auth, Users, Organizations, Logs, Checklists, Automation, Overrides, Reports, Documents

#### Database — PostgreSQL
- Primary relational datastore
- Main entities: `users`, `organizations`, `locations`, `roles`, `checklist_templates`, `checklist_entries`, `daily_logs`, `override_records`, `documents`, `incidents`, `audit_events`, `reminder_rules`
- All write operations generate an `audit_event` record

#### File storage
- Uploaded files are stored in a local document folder (`~/.local/share/complyfood/documents` on Linux)
- S3-compatible object storage is also supported when configured
- File references are stored in the database and downloaded through the API layer

#### Reporting service
- Current implementation provides filtered summaries, incident and override breakdowns, CSV export, and a simple server-generated PDF
- Reporting can later move to a richer PDF generation strategy if needed
- Triggered on-demand or via scheduled jobs

---

### Key architectural decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| API style | REST (v1) | Simple, widely understood, easy to test |
| Auth | JWT + RBAC | Stateless, role-controlled, standard |
| DB | PostgreSQL | Relational integrity, JSONB flexibility, strong ecosystem |
| Containerisation | Docker / Docker Compose | Reproducible local PostgreSQL database |
| PDF reports | Server-side generation | Consistent formatting, no client-side dependency |
| Override tracking | Immutable audit log | Compliance requirement — records must not be deleted |

---

### Security considerations
- All API endpoints require authentication (except login / password reset)
- RBAC enforced at the API layer on every route
- Organization-scoped queries are enforced on user, audit, and organization management flows
- Override records and audit events are append-only; no delete endpoint exposed
- File uploads should be size-limited and virus-scanned before wider use
- The local web app listens on localhost only
- Secrets managed via environment variables; no credentials in source code

---

### Local setup
```
Browser → Web app (127.0.0.1:3000) → API (127.0.0.1:4000) → Local PostgreSQL (127.0.0.1:5432)
                                                             → Local document folder
```
- Started with `./start-complyfood.sh`
- Local PostgreSQL in Docker (or your own PostgreSQL server)
- Logs are in `~/.local/share/complyfood/logs`
- Encrypted online backup and restore are the next planned step

---

### Repository structure
```
ComplyFood-Desktop/
├─ apps/
│  ├─ web/              # Next.js frontend
│  └─ api/              # Backend API (NestJS or FastAPI)
├─ packages/
│  ├─ ui/               # Shared React component library
│  ├─ shared/           # Shared TypeScript types and utilities
│  └─ config/           # Shared ESLint, Prettier, tsconfig
├─ docs/
│  ├─ product/          # Product specs (MVP scope, vision, plan)
│  ├─ architecture/     # Technical architecture docs
│  └─ operations/       # User guide and operating notes
├─ infra/               # Local database configuration
├─ scripts/             # Local setup and database scripts
├─ tests/               # Integration and end-to-end tests
└─ README.md
```
