# ComplyFood User Guide

## Admin
- Sign in and maintain the organization profile
- Add locations and manage user roles
- Configure presets and reminder schedules
- Generate daily tasks when needed
- Review reports, documents, and audit history
- Use Exception Mode for controlled backdating/unlock actions with mandatory reason
- Generate and maintain the HACCP Manual with version history and PDF export
- Upload an existing HACCP manual file when the business already has one
- Store organization-level compliance documents such as layouts, permits, certificates, procedures, and inspection evidence

## Staff
- Review daily logs from the dashboard or the logs page
- Confirm generated tasks
- Create manual log entries when needed
- Submit overrides with a mandatory reason
- Upload supporting documents
- Use phone camera temperature capture with explicit consent and manual confirmation

## Simple HACCP (small bars and caffetterias)
- Open **Simple HACCP** in the sidebar.
- **Setup**: business type, ASL, responsible person, pastries and small kitchen dishes, cold units with limits.
- **Today**: tick the checks after doing them and confirm once per opening day; record any problem as a deviation.
- **Self-control plan**: read or print the short plan, or download the PDF inspection pack with the plan, confirmations and deviations.
- The plan follows EU Commission Notice 2022/C 355/01 flexibility. It is a template; ask your ASL before relying on exception-only records. See [Simple HACCP](simple-haccp.md).
- The app never invents temperature readings. Enter a reading only if you really measured it.

## Daily workflow
1. Check the dashboard for pending tasks and reminders
2. Open **Daily Checks** to enter actual readings and confirm checks performed; unfinished checks remain pending
3. Open **Daily Logs** for cleaning, receiving, incidents, and historical server-stored readings
4. Use **Checklists** to create checklist-based daily tasks
5. Review **Reports** for compliance summaries and exports
6. Store supporting files in **Documents**
7. Admins maintain **HACCP Manual** templates, sections, approvals, and exports

Administrators can configure an opt-in daily or weekly temperature-check schedule, review ambiguous records, and import browser-local readings through PIN-protected **Supermode**. See [Supermode and Daily Checks](supermode-daily-checks.md) for scheduling, data classification, and recovery procedures.

## Historical temperature records
- The annual temperature sheets cover the three bar counters and the kitchen chest freezer; Sundays display as closed days.
- Upload each original PDF to **Documents** before importing any transcription.
- Admins can import reviewed C/NC source marks from **Daily Logs**. Each line contains `YYYY-MM-DD | source page | equipment number (1–4) | C or NC`.
- Imported records retain the source PDF, page, original outcome, importing account, and import timestamp. They are immutable; corrections should be added as separate reviewed records.
- The import does not create numeric readings. Never substitute estimated or generated temperatures for source measurements.
- Weekly cleaning checks record C/A/NC for each category, the authenticated responsible user, and require a corrective action for any NC result.
- Admins can transcribe historical cleaning checks from **Daily Logs** as `YYYY-MM | week | source page | 11 comma-separated C/A/NC outcomes | corrective action (optional)`. These forms identify a month and numbered week, not an exact day; the import preserves that precision and leaves any unrecorded corrective action blank.
