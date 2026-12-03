-- Role model v2. RENAME VALUE keeps every existing row and its permissions:
-- ADMIN -> MANAGER, PROJECT_MANAGER -> SUPERVISOR (same project-scoped rights), MEMBER -> WORKER.
ALTER TYPE "public"."role" RENAME VALUE 'ADMIN' TO 'MANAGER';--> statement-breakpoint
ALTER TYPE "public"."role" RENAME VALUE 'PROJECT_MANAGER' TO 'SUPERVISOR';--> statement-breakpoint
ALTER TYPE "public"."role" RENAME VALUE 'MEMBER' TO 'WORKER';
