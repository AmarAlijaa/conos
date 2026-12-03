import { and, asc, count, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { activityEvents, companies, memberships, projectMembers, projects, tasks, users } from "@/db/schema";
import { todayIn } from "@/lib/dates";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { canAccessExpenses, canEditProject, can } from "@/lib/permissions";
import { projectSchema, uuidSchema, type ProjectSort } from "@/lib/validation";
import { isUniqueViolation } from "../db-errors";
import { requireCapability, requireMembership } from "../tenant";
import { recordActivity } from "./activity";

type ProjectStatus = (typeof projects.$inferSelect)["status"];
export const PAGE_SIZE = 25;
const TRACKED = ["name", "code", "clientName", "location", "description", "status", "startDate", "targetEndDate", "managerId", "budget", "currency"] as const;

async function assertManagerInCompany(tx: Tx, companyId: string, managerId: string | undefined) {
  if (!managerId) return;
  const [m] = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.companyId, companyId), eq(memberships.userId, managerId), eq(memberships.status, "ACTIVE")))
    .limit(1);
  if (!m) throw new ValidationError("Choose a project manager from your team");
}

export async function loadProject(tx: Tx | typeof db, companyId: string, projectId: string) {
  if (!uuidSchema.safeParse(projectId).success) throw new NotFoundError();
  const [project] = await tx.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.companyId, companyId))).limit(1);
  if (!project) throw new NotFoundError();
  return project;
}

/** Replaces the project roster. Everyone must be an active member of the same company. */
async function syncTeam(tx: Tx, companyId: string, projectId: string, actorId: string, rawIds: string[]) {
  const ids = [...new Set(rawIds)];
  if (ids.length) {
    const ok = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.companyId, companyId), eq(memberships.status, "ACTIVE"), inArray(memberships.userId, ids)));
    if (ok.length !== ids.length) throw new ValidationError("Choose team members from your team");
  }
  const current = await tx.select({ userId: projectMembers.userId }).from(projectMembers).where(and(eq(projectMembers.companyId, companyId), eq(projectMembers.projectId, projectId)));
  const have = new Set(current.map((c) => c.userId));
  const want = new Set(ids);
  const add = ids.filter((id) => !have.has(id));
  const remove = [...have].filter((id) => !want.has(id));
  if (add.length) await tx.insert(projectMembers).values(add.map((userId) => ({ companyId, projectId, userId, addedBy: actorId })));
  if (remove.length) await tx.delete(projectMembers).where(and(eq(projectMembers.companyId, companyId), eq(projectMembers.projectId, projectId), inArray(projectMembers.userId, remove)));
  if (add.length || remove.length) await recordActivity(tx, { companyId, actorId, entityType: "project", entityId: projectId, action: "project.team_updated", metadata: { added: add.length, removed: remove.length } });
}

export async function getProjectTeam(actorId: string, companyId: string, projectId: string) {
  await requireCapability(actorId, companyId, "projects:view");
  await loadProject(db, companyId, projectId);
  return db
    .select({ userId: users.id, name: users.name, role: memberships.role })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .innerJoin(memberships, and(eq(memberships.userId, projectMembers.userId), eq(memberships.companyId, projectMembers.companyId)))
    .where(and(eq(projectMembers.companyId, companyId), eq(projectMembers.projectId, projectId)))
    .orderBy(asc(users.name));
}

export type TaskStats = { open: number; overdue: number; blocked: number; done: number; nextDue: string | null };
const EMPTY_STATS: TaskStats = { open: 0, overdue: 0, blocked: 0, done: 0, nextDue: null };

/** Task health per project, in the company's time zone. Computed by the database; projects without tasks get zeros. */
async function taskStats(companyId: string, projectIds: string[]): Promise<Map<string, TaskStats>> {
  const out = new Map<string, TaskStats>(projectIds.map((id) => [id, { ...EMPTY_STATS }]));
  if (!projectIds.length) return out;
  const [company] = await db.select({ tz: companies.timezone }).from(companies).where(eq(companies.id, companyId));
  const today = todayIn(company?.tz ?? "UTC");
  const rows = await db
    .select({
      projectId: tasks.projectId,
      open: sql<number>`count(*) filter (where ${tasks.status} <> 'DONE')::int`,
      overdue: sql<number>`count(*) filter (where ${tasks.status} <> 'DONE' and ${tasks.dueDate} < ${today}::date)::int`,
      blocked: sql<number>`count(*) filter (where ${tasks.status} = 'BLOCKED')::int`,
      done: sql<number>`count(*) filter (where ${tasks.status} = 'DONE')::int`,
      nextDue: sql<string | null>`min(${tasks.dueDate}) filter (where ${tasks.status} <> 'DONE' and ${tasks.dueDate} >= ${today}::date)::text`,
    })
    .from(tasks)
    .where(and(eq(tasks.companyId, companyId), inArray(tasks.projectId, projectIds)))
    .groupBy(tasks.projectId);
  for (const r of rows) out.set(r.projectId, { open: r.open, overdue: r.overdue, blocked: r.blocked, done: r.done, nextDue: r.nextDue });
  return out;
}

export async function getProjectHealth(actorId: string, companyId: string, projectId: string): Promise<TaskStats> {
  await requireCapability(actorId, companyId, "projects:view");
  await loadProject(db, companyId, projectId);
  return (await taskStats(companyId, [projectId])).get(projectId) ?? { ...EMPTY_STATS };
}

export async function createProject(actorId: string, companyId: string, input: unknown) {
  await requireCapability(actorId, companyId, "projects:create");
  const data = projectSchema.parse(input);
  try {
    return await db.transaction(async (tx) => {
      await assertManagerInCompany(tx, companyId, data.managerId);
      let currency = data.currency;
      if (data.budget && !currency) {
        const [c] = await tx.select({ cur: companies.defaultCurrency }).from(companies).where(eq(companies.id, companyId));
        currency = c?.cur;
      }
      const [project] = await tx
        .insert(projects)
        .values({
          companyId, createdBy: actorId, name: data.name, code: data.code ?? null, clientName: data.clientName ?? null,
          location: data.location ?? null, description: data.description ?? null, status: data.status,
          startDate: data.startDate ?? null, targetEndDate: data.targetEndDate ?? null, managerId: data.managerId ?? null,
          budget: data.budget ?? null, currency: data.budget ? (currency ?? null) : null,
        })
        .returning();
      if (!project) throw new Error("Project insert failed");
      await recordActivity(tx, { companyId, actorId, entityType: "project", entityId: project.id, action: "project.created", metadata: { name: project.name } });
      if (data.teamIds?.length) await syncTeam(tx, companyId, project.id, actorId, data.teamIds);
      return project;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new ConflictError("Another project already uses this code");
    throw e;
  }
}

export async function listProjects(
  actorId: string, companyId: string,
  opts: { status?: ProjectStatus; q?: string; page?: number; sort?: ProjectSort; mine?: boolean } = {},
) {
  await requireCapability(actorId, companyId, "projects:view");
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const q = opts.q?.trim().slice(0, 100);
  const where = and(
    eq(projects.companyId, companyId),
    opts.status ? eq(projects.status, opts.status) : ne(projects.status, "ARCHIVED"),
    opts.mine ? or(eq(projects.managerId, actorId), sql`exists (select 1 from ${projectMembers} pm where pm.project_id = ${projects.id} and pm.user_id = ${actorId})`) : undefined,
    q ? or(ilike(projects.name, `%${q.replace(/[%_\\]/g, "\\$&")}%`), ilike(projects.code, `%${q.replace(/[%_\\]/g, "\\$&")}%`), ilike(projects.clientName, `%${q.replace(/[%_\\]/g, "\\$&")}%`)) : undefined,
  );
  const order: SQL[] =
    opts.sort === "name" ? [asc(projects.name), asc(projects.id)]
    : opts.sort === "due" ? [sql`${projects.targetEndDate} asc nulls last`, asc(projects.name), asc(projects.id)]
    : opts.sort === "status" ? [asc(projects.status), asc(projects.name), asc(projects.id)]
    : [desc(projects.updatedAt), desc(projects.id)];
  const [rows, [total]] = await Promise.all([
    db
      .select({ project: projects, managerName: users.name })
      .from(projects)
      .leftJoin(users, eq(users.id, projects.managerId))
      .where(where)
      .orderBy(...order)
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(projects).where(where),
  ]);
  const stats = await taskStats(companyId, rows.map((r) => r.project.id));
  const items = rows.map((r) => ({ ...r, stats: stats.get(r.project.id) ?? { ...EMPTY_STATS } }));
  return { items, total: total?.n ?? 0, page, pageSize: PAGE_SIZE };
}

export async function getProject(actorId: string, companyId: string, projectId: string) {
  const membership = await requireCapability(actorId, companyId, "projects:view");
  const project = await loadProject(db, companyId, projectId);
  const [manager] = project.managerId ? await db.select({ name: users.name }).from(users).where(eq(users.id, project.managerId)) : [];
  return {
    project,
    managerName: manager?.name ?? null,
    canEdit: project.status !== "ARCHIVED" && canEditProject(membership.role, actorId, project),
    canArchive: can(membership.role, "projects:archive"),
    canExpenses: canAccessExpenses(membership.role, actorId, project),
  };
}

export async function updateProject(actorId: string, companyId: string, projectId: string, input: unknown) {
  const membership = await requireMembership(actorId, companyId);
  const data = projectSchema.parse(input);
  try {
    return await db.transaction(async (tx) => {
      const existing = await loadProject(tx, companyId, projectId);
      if (existing.status === "ARCHIVED") throw new ConflictError("Restore this project before editing it");
      if (!canEditProject(membership.role, actorId, existing)) throw new ForbiddenError();
      await assertManagerInCompany(tx, companyId, data.managerId);
      let currency = data.currency;
      if (data.budget && !currency) {
        const [c] = await tx.select({ cur: companies.defaultCurrency }).from(companies).where(eq(companies.id, companyId));
        currency = c?.cur;
      }
      const next = {
        name: data.name, code: data.code ?? null, clientName: data.clientName ?? null, location: data.location ?? null,
        description: data.description ?? null, status: data.status, startDate: data.startDate ?? null,
        targetEndDate: data.targetEndDate ?? null, managerId: data.managerId ?? null,
        budget: data.budget ?? null, currency: data.budget ? (currency ?? null) : null,
      };
      const same = (k: (typeof TRACKED)[number]) =>
        k === "budget"
          ? existing.budget === next.budget || (existing.budget !== null && next.budget !== null && Number(existing.budget) === Number(next.budget)) // change-detection only; never stored
          : (existing[k] ?? null) === (next[k] ?? null);
      const changed = TRACKED.filter((k) => !same(k));
      const [updated] = await tx.update(projects).set(next).where(and(eq(projects.id, projectId), eq(projects.companyId, companyId))).returning();
      if (!updated) throw new NotFoundError();
      if (changed.length) await recordActivity(tx, { companyId, actorId, entityType: "project", entityId: projectId, action: "project.updated", metadata: { fields: changed } });
      if (data.teamIds !== undefined) await syncTeam(tx, companyId, projectId, actorId, data.teamIds);
      return updated;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new ConflictError("Another project already uses this code");
    throw e;
  }
}

export async function archiveProject(actorId: string, companyId: string, projectId: string) {
  await requireCapability(actorId, companyId, "projects:archive");
  await db.transaction(async (tx) => {
    const p = await loadProject(tx, companyId, projectId);
    if (p.status === "ARCHIVED") return;
    await tx.update(projects).set({ status: "ARCHIVED", statusBeforeArchive: p.status }).where(and(eq(projects.id, projectId), eq(projects.companyId, companyId)));
    await recordActivity(tx, { companyId, actorId, entityType: "project", entityId: projectId, action: "project.archived" });
  });
}

export async function restoreProject(actorId: string, companyId: string, projectId: string) {
  await requireCapability(actorId, companyId, "projects:archive");
  await db.transaction(async (tx) => {
    const p = await loadProject(tx, companyId, projectId);
    if (p.status !== "ARCHIVED") return;
    await tx.update(projects).set({ status: p.statusBeforeArchive ?? "PLANNED", statusBeforeArchive: null }).where(and(eq(projects.id, projectId), eq(projects.companyId, companyId)));
    await recordActivity(tx, { companyId, actorId, entityType: "project", entityId: projectId, action: "project.restored" });
  });
}

export async function getProjectActivity(actorId: string, companyId: string, projectId: string) {
  const membership = await requireCapability(actorId, companyId, "projects:view");
  const project = await loadProject(db, companyId, projectId);
  const seeExpenses = canAccessExpenses(membership.role, actorId, project);
  return db
    .select({ id: activityEvents.id, action: activityEvents.action, metadata: activityEvents.metadata, createdAt: activityEvents.createdAt, actorName: users.name })
    .from(activityEvents)
    .leftJoin(users, eq(users.id, activityEvents.actorId))
    .where(and(
      eq(activityEvents.companyId, companyId),
      seeExpenses ? undefined : ne(activityEvents.entityType, "expense"), // expense events contain amounts
      or(and(eq(activityEvents.entityType, "project"), eq(activityEvents.entityId, projectId)), sql`${activityEvents.metadata}->>'projectId' = ${projectId}`),
    ))
    .orderBy(desc(activityEvents.createdAt))
    .limit(50);
}

export async function listProjectOptions(actorId: string, companyId: string) {
  await requireCapability(actorId, companyId, "projects:view");
  return db
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(and(eq(projects.companyId, companyId), ne(projects.status, "ARCHIVED")))
    .orderBy(asc(projects.name))
    .limit(200);
}
