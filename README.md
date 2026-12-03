# ConOS (M0–M5)
Auth, workspaces, roles, invitations, projects, tasks, dashboard, expenses, password reset, settings. See CHANGELOG.md and docs/ADR-001-stack.md.

## Run
```bash
cp .env.example .env        # set AUTH_SECRET (openssl rand -base64 32)
docker compose up -d db
npm install
npm run db:migrate
npm run dev
```
## Checks
`npm run lint && npm run typecheck && npm test && npm run build`
(tests need `DATABASE_URL` pointing at a migrated Postgres)

## Schema changes
Edit `src/db/schema.ts`, then `npm run db:generate` and `npm run db:migrate`. Commit `drizzle/`.

## Production notes
Set `AUTH_URL` and `AUTH_SECRET`. Replace the in-memory rate limiter with a shared store before running multiple instances. Test a backup restore before real customer data.
