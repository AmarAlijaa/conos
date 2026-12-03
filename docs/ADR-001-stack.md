# ADR-001: Stack choices (M0)
- Modular monolith: Next.js 15 (App Router) + TypeScript strict + Tailwind 3.
- PostgreSQL via **Drizzle** (not Prisma): Prisma's engine download was blocked in the build sandbox; Drizzle is pure JS, SQL migrations are plain files in `drizzle/`. Revisit freely, nothing yet depends on it beyond `src/db`.
- Auth.js v5 (beta) Credentials + JWT sessions, bcryptjs cost 12. Beta status is a known risk; the auth surface is isolated in `src/auth*.ts` and `src/features/auth`.
- Tenant gate: every service calls `requireMembership` / `requireCapability` (src/server/tenant.ts) with the session user id. Non-members get NotFound.
- Assumptions (blueprint defaults): English UI, one workspace per user (schema allows more), company default currency, OWNER not invitable in MVP, rate limiter is in-memory (single instance).

# M2 assumptions (projects)
- All active members can view all company projects (needed so members can later see task context). Create: Owner/Admin/PM. Edit: Owner/Admin any, PM only projects they manage. Archive/restore: Owner/Admin.
- Archived is a status; the prior status is kept and restored. Archived projects are read-only until restored and hidden from the default list.
- Budget is optional; stored as numeric(14,2) and handled as a string. If a budget is entered without a currency, the company default is used.
- Project manager must be an active member of the same company (enforced server-side).
- Tabs shown are Overview and Activity; Tasks/Expenses/Documents tabs appear with their milestones.

# M3 assumptions (tasks)
- Everyone in the company can view all tasks and comment (unless the project is archived). Create, edit, reassign, delete follow project edit rights (Owner/Admin any project; PM only projects they manage). An assignee can change the status of their own task but not edit its fields.
- Any status can move to any other. Done records completed_at/completed_by; leaving Done clears them (DB check keeps status and completed_at consistent).
- Tasks on archived projects are read-only until the project is restored.
- "Overdue" = due date before today in the company's time zone and not Done.
- Tenant safety is also enforced by composite foreign keys (tasks -> projects, comments -> tasks on company_id + id).
- Task deletion is a hard delete; the audit event (with the title) is kept in the activity log.
- Assignment notifications are P1 (M7) and not built yet.

# M4 assumptions (dashboard)
- One dashboard for every role: KPIs (active projects, open, overdue, blocked tasks), Overdue, Blocked, My tasks, Due in the next 7 days, Active projects (with per-project open/overdue counts), Recent activity (last 10 events).
- Company-wide task figures and lists exclude tasks of archived projects, so each KPI matches the list it links to. A project's own Tasks tab still shows everything.
- "Due soon" = not done, due from today through today + 7 days in the company's time zone (DUE_SOON_DAYS).
- All members see the recent-activity feed (it holds roles and titles, no emails). Tighten via a capability if needed.
- No financial figures on the dashboard until expenses (M5) and their permissions exist.

# M5 assumptions (expenses) — blueprint defaults, confirm with the founder
- Access: Owner/Admin see and manage expenses on every project. Project managers only on projects they manage. Members have no expense access (blueprint "Configurable" → restrictive default). View and manage rights are the same.
- Void, never delete. Edits are allowed until voided; every edit records changed fields (and old/new amount + currency) in the activity log. Voiding needs a reason, is retry-safe, and excludes the expense from totals. Voided expenses are not editable. Archived projects are read-only.
- Money: numeric(14,2) handled as strings; sums are computed by Postgres numeric; DB check amount > 0. Each expense keeps its own currency. Totals are per currency, never converted. Budget vs spend compares only expenses in the project's budget currency and says when other currencies exist.
- Categories are a fixed list (materials, labor, equipment, subcontractor, transport, permits & fees, other). Assumption: local categories may need to change after validation with contractors.
- Vendor, note and reference number are optional. Receipt attachments wait for the Documents module (M7).
- Expense activity events contain amounts, so they are hidden from users without expense access (dashboard feed and project activity).
- No financial figures on the dashboard yet (decide separately who should see them).

# Account & settings assumptions
- Password reset: single-use, 1-hour token (only its hash is stored), a new request invalidates older links, responses never reveal whether an email has an account, rate-limited. **No email provider is chosen**: in development the link is printed to the server console; in production nothing is sent. Pick a provider before real users.
- Known limitation: sessions are stateless JWTs, so a password change/reset does not sign out other devices. Fix with a session version if needed.
- Settings: Owner/Admin edit company name, time zone and default currency (new records only). Everyone edits their own name and password (current password required).

# Project design review (blueprint alignment) — decisions
- Project page leads with health: open / overdue / blocked tasks, next deadline, and (only for people with expense access) spend vs budget. The projects list shows open/overdue/blocked per project. Numbers come from the same database rules as the task lists they link to.
- Project team: a roster (`project_members`), set on the project form. **Informational**: it does not restrict who can see a project and does not grant edit rights; permissions still follow role + named manager. Used for the "My projects" filter. Revisit if contractors need per-project visibility.
- Currencies are chosen from an ISO 4217 list (src/lib/currencies.ts) and validated on the server; typos are rejected. The list is a broad subset, so add a code there if one is missing.
- Dates are displayed through `formatDate` (src/lib/i18n.ts, default `en-GB`). Timestamps stay ISO-style in the company time zone.
- **Not done: UI string extraction.** Text is still written inline in components. Extracting every string only pays off once the language decision (English / Albanian / Macedonian) is made; doing it earlier would be churn.

# R0 assumptions (roles)
- Role names changed to Owner, Manager, Site supervisor, Field worker; rights are unchanged by the rename. A supervisor can still edit only projects where they are the named project manager.
- Supervisors land on Today and also get the company Overview for now; a supervisor-scoped dashboard is planned.
- Workers currently keep read access to company projects/tasks (documented earlier); R2 narrows this to projects they belong to or have tasks in.

# R1 assumptions (registration)
- Company code = request to join, always approved by an Owner or Manager. Rationale: codes get forwarded; automatic joining would give a leaked code access to company data.
- Managers may approve any of Manager/Site supervisor/Field worker (same rule as invitations). Only the company creator is Owner.
- Invitation links reveal only company name, role and invited email to anyone holding the link; they stay single-use and expire after 7 days.
- Email addresses are not verified yet; an invitation holder can register the invited address. Email verification comes with the mail provider.
