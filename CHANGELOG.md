# Changelog / implementation log

## R1 — Two registration journeys
- `/sign-up` now asks "I run a company" or "I work for a company". The old generic sign-up (account with no company) is removed.
- Company owner: `/sign-up/company` creates account + workspace + OWNER membership in one transaction (a taken email leaves no orphan company).
- Employee with an invitation: `/invite/:token` is public and shows company, role and invited email. A new worker enters only name + password; email and role come from the invitation, claimed atomically. If the email already has an account, the invitation is not burned and they sign in to accept.
- Employee with a company code: `/sign-up/join` (or `/onboarding` when already signed in) creates the account and a PENDING join request; a bad code creates nothing. Codes are 8 characters from an unambiguous alphabet, shown as `ABCD-2345`, typed case/space/dash-insensitively.
- Approval required (decision): a code never grants access by itself. Owners and managers see "Waiting for your approval" on Team, pick the role (default Field worker; OWNER cannot be assigned), then Approve or Decline. Codes are created, regenerated (old one stops working) or turned off from Team.
- Role assignment is server-only: no sign-up form or request carries a role (tested, including a client trying to send one).
- Migration `0006`: `companies.join_code` (unique, nullable) and `join_requests` (one pending request per person and company, enforced by a partial unique index).
- `/join/pending` shows request status and sends the user straight into the workspace once approved. `/` routes: company -> its role home; pending request -> pending page; otherwise -> onboarding.
- Rate limits (in-memory, single instance): sign-up per email, code attempts per email/user, invitation sign-ups per token.
- Tests: 137 total (was 116). New `tests/onboarding.test.ts` (21): atomic owner sign-up, invitation sign-up rules, code lifecycle and permissions, approval/rejection, cross-company isolation, re-joining after deactivation, audit events.
- Verified (Node 22 / Postgres 16): typecheck, lint, tests, production build, and an HTTP smoke test of the new pages (chooser, forms, public invite page, team approvals, pending page, onboarding, redirects).
- Not verified: submitting the forms in a real browser/phone (server actions are covered by service tests, not end-to-end); no email delivery yet, so invitation links are still copied by hand.

## R0 — Roles, role-aware shell, design tokens
- Role model v2 (migration `0005`, data-preserving `RENAME VALUE`, proven on a database holding rows with the old roles): ADMIN -> MANAGER, PROJECT_MANAGER -> SUPERVISOR (same project-scoped rights), MEMBER -> WORKER. Labels: Owner, Manager, Site supervisor, Field worker (`src/lib/roles.ts`).
- Role-specific navigation: office roles get Overview/Projects/Tasks/Expenses/Team; supervisors start on Today; field workers get Today, My tasks, Account only. Desktop sidebar; on phones a bottom tab bar (safe-area aware) and a Menu for settings and sign-out.
- Role-aware entry point `/c/:id` sends owner/manager to Overview and supervisor/worker to Today. Invitation accept and sign-in use it.
- New `dashboard:view` capability (Owner, Manager, Supervisor). Field workers are refused by the server, not just hidden; `/overview` redirects them to Today.
- Today page (first cut): the user's open tasks grouped Overdue / Today / Coming up.
- Design tokens: warm concrete neutrals, hi-vis amber accent (`hivis`, `.btn-site` for big site actions), viewport-fit=cover.
- Fix: `vitest.config.mts` alias broke when the project path contained a space (e.g. "conos copy"); now uses `fileURLToPath`.
- Tests: 116 total (was 106). New `tests/roles.test.ts`; dashboard and expense-leak tests updated for the worker rule.
- Verified (Node 22 / Postgres 16): typecheck, lint, tests, production build, and a smoke test as owner, manager, supervisor and worker (navigation, landing page, worker bounced from /overview, project health block, no expense data for workers).
- Not verified: UI in a real browser or on a phone; no Playwright tests.
- Still open: field workers can still open project and company task pages by URL (visibility scoping comes with R2); string extraction/translation; registration journeys (R1); landing page (R7).

## Project design review fixes
- Project Overview now shows health (open/overdue/blocked tasks, next deadline, spend vs budget for permitted roles) and the team; projects list shows per-project task counts.
- Project tabs show the current section; tab bar scrolls on narrow screens.
- Projects list: sorting (recent, name, target end date, status), "My projects" filter, "Open" filter renamed "All" (it always included Completed projects).
- Project team (migration `0004`): choose members on the project form; changes are audited; only active members of the same company are accepted.
- Currency is a validated dropdown everywhere (projects, expenses, company settings, onboarding).
- Dates shown through a locale-aware helper instead of raw ISO strings.
- Tests: 106 total (was 96).
- Not done: extraction of UI strings for translation (waiting on the language decision); not checked in a real browser or phone.

## M5 — Expenses, plus password reset and settings
- Expenses: project-linked records (amount, currency, category, date, vendor, reference, note); project Expenses tab with cost summary (per currency, per category, budget vs spend), company Expenses list with filters, detail, edit, void-with-reason. Migration `0003`.
- Permissions and privacy: Owner/Admin all projects, PM managed projects only, Members none; expense events hidden from users without access.
- Password reset (forgot-password, reset link, single-use hashed tokens) and Settings page (company, profile, password). Mail is a dev-console placeholder (no provider yet).
- Tests: 96 total (was 63). New: decimal-exact totals, validation, role matrix, tenant isolation incl. DB constraints, audit trail, void/archive rules, budget maths, activity leakage, reset-token lifecycle, settings.
- Found and fixed while testing: empty totals returned "0" instead of "0.00".
- Verified (Node 22 / Postgres 16): typecheck, lint, tests, production build, route smoke test (new pages respond, private routes redirect to sign-in).
- Not verified: UI in a real browser/phone; no Playwright end-to-end tests yet; no email delivery.

## M4 — Dashboard
- Overview page: KPIs (active projects, open / overdue / blocked tasks), Overdue, Blocked, My tasks, Due in next 7 days, Active projects with per-project counts, Recent activity (last 10).
- `getDashboard` (src/server/services/dashboard.ts): company-scoped, capability-checked; task figures exclude archived projects so each KPI equals the list it links to.
- Task list filters used by dashboard links: `status`, `assignee=me`, `due=overdue|week`; projects list `status=ACTIVE`.
- Activity timestamps are shown in the company time zone (`formatDateTimeIn`), stored as UTC.
- Tests: dashboard figures, KPI-vs-list consistency, archived exclusion, tenant isolation, activity feed, date helpers.
- Verified locally (Node 22 / Postgres 16): `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
- Not verified: browser/mobile visual check of the Overview page; run it on a real phone before calling M4 done.

## M3 — Tasks · M2 — Projects · M0/M1 — Setup, auth, workspaces
See docs/ADR-001-stack.md for assumptions per milestone.
