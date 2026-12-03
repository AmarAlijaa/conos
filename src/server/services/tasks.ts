import { and, asc, count, desc, eq, gte, inArray, lt, lte, ne, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { companies, projects, taskComments, tasks, users } from "@/db/schema";
import { addDays, todayIn } from "@/lib/dates";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { canChangeTaskStatus, canManageTasks } from "@/lib/permissions";
import { commentSchema, taskSchema, taskStatusSchema, uuidSchema } from "@/lib/validation";
import { assertActiveMember, requireCapability, requireMembership } from "../tenant";
import { recordActivity } from "./activity";
import { loadProject } from "./projects";

type TaskStatus = (typeof tasks.$inferSelect)["status"];
type TaskPriority = (typeof tasks.$inferSelect)["priority"];
export const TASK_PAGE_SIZE = 25;
const TRACKED = ["title", "description", "priority", "startDate", "dueDate"] as const;
const ASSIGNEE_MSG = "Choose an assignee from your team";
const ARCHIVED_MSG = "Restore the project before changing its tasks";

async function loadTask(tx: Tx | typeof db, companyId: string, taskId: string) {
  if (!uuidSchema.safeParse(taskId).success) throw new NotFoundError();
  const [row] = await tx
    .select({ task: tasks, project: projects })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.companyId, tasks.companyId)))
    .where(and(eq(tasks.id, taskId), eq(tasks.companyId, companyId)))
    .limit(1);
  if (!row) throw new NotFoundError();
  return row;
}

export async function createTask(actorId: string, companyId: string, projectId: string, input: unknown) {
  const membership = await requireMembership(actorId, companyId);
  const data = taskSchema.parse(input);
  return db.transaction(async (tx) => {
    const project = await loadProject(tx, companyId, projectId);
    if (project.status === "ARCHIVED") throw new ConflictError(ARCHIVED_MSG);
    if (!canManageTasks(membership.role, actorId, project)) throw new ForbiddenError();
    await assertActiveMember(tx, companyId, data.assigneeId, ASSIGNEE_MSG);
    const [task] = await tx
      .insert(tasks)
      .values({
        companyId, projectId, creatorId: actorId, title: data.title, description: data.description ?? null, priority: data.priority,
        assigneeId: data.assigneeId ?? null, startDate: data.startDate ?? null, dueDate: data.dueDate ?? null,
      })
      .returning();
    if (!task) throw new Error("Task insert failed");
    await recordActivity(tx, { companyId, actorId, entityType: "task", entityId: task.id, action: "task.created", metadata: { projectId, title: task.title } });
    if (task.assigneeId) await recordActivity(tx, { companyId, actorId, entityType: "task", entityId: task.id, action: "task.assigned", metadata: { projectId, title: task.title, assigneeId: task.assigneeId } });
    return task;
  });
}

export type TaskFilters = {
  projectId?: string;
  assigneeId?: string | "unassigned";
  status?: TaskStatus | "open" | "all";
  priority?: TaskPriority;
  overdue?: boolean;
  /** Not-done tasks due from today through today + N days (company time zone). */
  dueWithinDays?: number;
  page?: number;
};

export async function listTasks(actorId: string, companyId: string, f: TaskFilters = {}) {
  await requireCapability(actorId, companyId, "tasks:view");
  const [company] = await db.select({ tz: companies.timezone }).from(companies).where(eq(companies.id, companyId));
  const today = todayIn(company?.tz ?? "UTC");
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const status = f.status ?? "open";
  const where = and(
    eq(tasks.companyId, companyId),
    f.projectId ? eq(tasks.projectId, f.projectId) : undefined,
    f.assigneeId === "unassigned" ? sql`${tasks.assigneeId} is null` : f.assigneeId ? eq(tasks.assigneeId, f.assigneeId) : undefined,
    status === "all" ? undefined : status === "open" ? ne(tasks.status, "DONE") : eq(tasks.status, status),
    f.priority ? eq(tasks.priority, f.priority) : undefined,
    f.overdue ? and(lt(tasks.dueDate, today), ne(tasks.status, "DONE")) : undefined,
    f.dueWithinDays !== undefined ? and(gte(tasks.dueDate, today), lte(tasks.dueDate, addDays(today, f.dueWithinDays)), ne(tasks.status, "DONE")) : undefined,
    // Company-wide views hide tasks of archived projects; a project's own tab still shows them.
    f.projectId ? undefined : ne(projects.status, "ARCHIVED"),
  );
  const [rows, [total]] = await Promise.all([
    db
      .select({ task: tasks, projectName: projects.name, assigneeName: users.name })
      .from(tasks)
      .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.companyId, tasks.companyId)))
      .leftJoin(users, eq(users.id, tasks.assigneeId))
      .where(where)
      .orderBy(sql`${tasks.dueDate} asc nulls last`, desc(tasks.priority), desc(tasks.createdAt), desc(tasks.id))
      .limit(TASK_PAGE_SIZE)
      .offset((page - 1) * TASK_PAGE_SIZE),
    db.select({ n: count() }).from(tasks).innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.companyId, tasks.companyId))).where(where),
  ]);
  const items = rows.map((r) => ({ ...r, overdue: !!r.task.dueDate && r.task.dueDate < today && r.task.status !== "DONE" }));
  return { items, total: total?.n ?? 0, page, pageSize: TASK_PAGE_SIZE, today };
}

export async function getTask(actorId: string, companyId: string, taskId: string) {
  const membership = await requireCapability(actorId, companyId, "tasks:view");
  const { task, project } = await loadTask(db, companyId, taskId);
  const ids = [task.assigneeId, task.creatorId, task.completedBy].filter((x): x is string => !!x);
  const people = ids.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)) : [];
  const name = (id: string | null) => people.find((p) => p.id === id)?.name ?? null;
  const [company] = await db.select({ tz: companies.timezone }).from(companies).where(eq(companies.id, companyId));
  const archived = project.status === "ARCHIVED";
  return {
    task,
    project: { id: project.id, name: project.name, archived },
    assigneeName: name(task.assigneeId), creatorName: name(task.creatorId), completedByName: name(task.completedBy),
    overdue: !!task.dueDate && task.dueDate < todayIn(company?.tz ?? "UTC") && task.status !== "DONE",
    canManage: !archived && canManageTasks(membership.role, actorId, project),
    canChangeStatus: !archived && canChangeTaskStatus(membership.role, actorId, project, task),
    canComment: !archived,
  };
}

export async function updateTask(actorId: string, companyId: string, taskId: string, input: unknown) {
  const membership = await requireMembership(actorId, companyId);
  const data = taskSchema.parse(input);
  return db.transaction(async (tx) => {
    const { task, project } = await loadTask(tx, companyId, taskId);
    if (project.status === "ARCHIVED") throw new ConflictError(ARCHIVED_MSG);
    if (!canManageTasks(membership.role, actorId, project)) throw new ForbiddenError();
    await assertActiveMember(tx, companyId, data.assigneeId, ASSIGNEE_MSG);
    const next = {
      title: data.title, description: data.description ?? null, priority: data.priority, assigneeId: data.assigneeId ?? null,
      startDate: data.startDate ?? null, dueDate: data.dueDate ?? null,
    };
    const changed = TRACKED.filter((k) => (task[k] ?? null) !== (next[k] ?? null));
    const [updated] = await tx.update(tasks).set(next).where(and(eq(tasks.id, taskId), eq(tasks.companyId, companyId))).returning();
    if (!updated) throw new NotFoundError();
    const meta = { projectId: task.projectId, title: updated.title };
    if (changed.length) await recordActivity(tx, { companyId, actorId, entityType: "task", entityId: taskId, action: "task.updated", metadata: { ...meta, fields: changed } });
    if ((task.assigneeId ?? null) !== next.assigneeId) await recordActivity(tx, { companyId, actorId, entityType: "task", entityId: taskId, action: "task.assigned", metadata: { ...meta, assigneeId: next.assigneeId } });
    return updated;
  });
}

export async function updateTaskStatus(actorId: string, companyId: string, taskId: string, status: unknown) {
  const membership = await requireMembership(actorId, companyId);
  const next = taskStatusSchema.parse(status);
  return db.transaction(async (tx) => {
    const { task, project } = await loadTask(tx, companyId, taskId);
    if (project.status === "ARCHIVED") throw new ConflictError(ARCHIVED_MSG);
    if (!canChangeTaskStatus(membership.role, actorId, project, task)) throw new ForbiddenError();
    if (task.status === next) return task;
    const [updated] = await tx
      .update(tasks)
      .set({ status: next, completedAt: next === "DONE" ? new Date() : null, completedBy: next === "DONE" ? actorId : null })
      .where(and(eq(tasks.id, taskId), eq(tasks.companyId, companyId)))
      .returning();
    if (!updated) throw new NotFoundError();
    await recordActivity(tx, { companyId, actorId, entityType: "task", entityId: taskId, action: "task.status_changed", metadata: { projectId: task.projectId, title: task.title, from: task.status, to: next } });
    return updated;
  });
}

export async function deleteTask(actorId: string, companyId: string, taskId: string) {
  const membership = await requireMembership(actorId, companyId);
  await db.transaction(async (tx) => {
    const { task, project } = await loadTask(tx, companyId, taskId);
    if (project.status === "ARCHIVED") throw new ConflictError(ARCHIVED_MSG);
    if (!canManageTasks(membership.role, actorId, project)) throw new ForbiddenError();
    await tx.delete(tasks).where(and(eq(tasks.id, taskId), eq(tasks.companyId, companyId)));
    await recordActivity(tx, { companyId, actorId, entityType: "task", entityId: taskId, action: "task.deleted", metadata: { projectId: task.projectId, title: task.title } });
  });
}

export async function addComment(actorId: string, companyId: string, taskId: string, input: unknown) {
  await requireCapability(actorId, companyId, "tasks:view");
  const { body } = commentSchema.parse(input);
  return db.transaction(async (tx) => {
    const { task, project } = await loadTask(tx, companyId, taskId);
    if (project.status === "ARCHIVED") throw new ConflictError(ARCHIVED_MSG);
    const [comment] = await tx.insert(taskComments).values({ companyId, taskId, authorId: actorId, body }).returning();
    if (!comment) throw new Error("Comment insert failed");
    await recordActivity(tx, { companyId, actorId, entityType: "task", entityId: taskId, action: "task.commented", metadata: { projectId: task.projectId, title: task.title, commentId: comment.id } });
    return comment;
  });
}

export async function listComments(actorId: string, companyId: string, taskId: string) {
  await requireCapability(actorId, companyId, "tasks:view");
  await loadTask(db, companyId, taskId);
  return db
    .select({ id: taskComments.id, body: taskComments.body, createdAt: taskComments.createdAt, authorName: users.name })
    .from(taskComments)
    .innerJoin(users, eq(users.id, taskComments.authorId))
    .where(and(eq(taskComments.taskId, taskId), eq(taskComments.companyId, companyId)))
    .orderBy(asc(taskComments.createdAt));
}
