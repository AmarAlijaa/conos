import { and, asc, count, desc, eq, ne, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, companies, projects, tasks, users } from "@/db/schema";
import { addDays, todayIn } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { requireCapability } from "../tenant";

export const DUE_SOON_DAYS = 7;
const RECENT_LIMIT = 10;

/**
 * One company-scoped snapshot. Task figures exclude tasks of archived projects so every number
 * matches what the corresponding filtered task list shows.
 */
export async function getDashboard(actorId: string, companyId: string) {
  const membership = await requireCapability(actorId, companyId, "dashboard:view");
  const seeExpenses = can(membership.role, "expenses:view_all");
  const [company] = await db.select({ tz: companies.timezone }).from(companies).where(eq(companies.id, companyId));
  const timeZone = company?.tz ?? "UTC";
  const today = todayIn(timeZone);
  const weekEnd = addDays(today, DUE_SOON_DAYS);

  const liveTasks = (where: SQL | undefined, order: SQL[], limit: number) =>
    db
      .select({ task: tasks, projectName: projects.name, assigneeName: users.name })
      .from(tasks)
      .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.companyId, tasks.companyId)))
      .leftJoin(users, eq(users.id, tasks.assigneeId))
      .where(and(eq(tasks.companyId, companyId), ne(projects.status, "ARCHIVED"), where))
      .orderBy(...order)
      .limit(limit)
      .then((rows) => rows.map((r) => ({ ...r, overdue: !!r.task.dueDate && r.task.dueDate < today && r.task.status !== "DONE" })));

  const open = ne(tasks.status, "DONE");
  const overdueCond = and(open, sql`${tasks.dueDate} < ${today}::date`);
  const soonCond = and(open, sql`${tasks.dueDate} >= ${today}::date`, sql`${tasks.dueDate} <= ${weekEnd}::date`);
  const dueAsc = sql`${tasks.dueDate} asc nulls last`;

  const [[kpi], [activeCount], activeProjects, overdue, blocked, dueSoon, mine, recent] = await Promise.all([
    db
      .select({
        open: sql<number>`count(*) filter (where ${tasks.status} <> 'DONE')::int`,
        overdue: sql<number>`count(*) filter (where ${tasks.status} <> 'DONE' and ${tasks.dueDate} < ${today}::date)::int`,
        blocked: sql<number>`count(*) filter (where ${tasks.status} = 'BLOCKED')::int`,
        dueSoon: sql<number>`count(*) filter (where ${tasks.status} <> 'DONE' and ${tasks.dueDate} >= ${today}::date and ${tasks.dueDate} <= ${weekEnd}::date)::int`,
      })
      .from(tasks)
      .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.companyId, tasks.companyId)))
      .where(and(eq(tasks.companyId, companyId), ne(projects.status, "ARCHIVED"))),
    db.select({ n: count() }).from(projects).where(and(eq(projects.companyId, companyId), eq(projects.status, "ACTIVE"))),
    db
      .select({
        id: projects.id, name: projects.name, code: projects.code, clientName: projects.clientName, targetEndDate: projects.targetEndDate,
        managerName: users.name,
        openTasks: sql<number>`count(${tasks.id}) filter (where ${tasks.status} <> 'DONE')::int`,
        overdueTasks: sql<number>`count(${tasks.id}) filter (where ${tasks.status} <> 'DONE' and ${tasks.dueDate} < ${today}::date)::int`,
      })
      .from(projects)
      .leftJoin(tasks, and(eq(tasks.projectId, projects.id), eq(tasks.companyId, projects.companyId)))
      .leftJoin(users, eq(users.id, projects.managerId))
      .where(and(eq(projects.companyId, companyId), eq(projects.status, "ACTIVE")))
      .groupBy(projects.id, users.name)
      .orderBy(sql`${projects.targetEndDate} asc nulls last`, asc(projects.name))
      .limit(8),
    liveTasks(overdueCond, [dueAsc, desc(tasks.priority)], 8),
    liveTasks(eq(tasks.status, "BLOCKED"), [dueAsc, desc(tasks.priority)], 5),
    liveTasks(soonCond, [dueAsc, desc(tasks.priority)], 8),
    liveTasks(and(open, eq(tasks.assigneeId, actorId)), [dueAsc, desc(tasks.priority)], 5),
    db
      .select({
        id: activityEvents.id, action: activityEvents.action, metadata: activityEvents.metadata, createdAt: activityEvents.createdAt,
        entityType: activityEvents.entityType, entityId: activityEvents.entityId, actorName: users.name, projectName: projects.name,
      })
      .from(activityEvents)
      .leftJoin(users, eq(users.id, activityEvents.actorId))
      .leftJoin(projects, and(eq(activityEvents.entityType, "project"), sql`${projects.id}::text = ${activityEvents.entityId}`, eq(projects.companyId, activityEvents.companyId)))
      .where(and(eq(activityEvents.companyId, companyId), seeExpenses ? undefined : ne(activityEvents.entityType, "expense"))) // expense events contain amounts
      .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
      .limit(RECENT_LIMIT),
  ]);

  return {
    today, timeZone,
    kpis: { activeProjects: activeCount?.n ?? 0, openTasks: kpi?.open ?? 0, overdueTasks: kpi?.overdue ?? 0, blockedTasks: kpi?.blocked ?? 0, dueSoonTasks: kpi?.dueSoon ?? 0 },
    activeProjects, overdue, blocked, dueSoon, mine, recent,
  };
}
