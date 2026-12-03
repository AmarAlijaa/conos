import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { companies, users } from "@/db/schema";
import { addDays, formatDateTimeIn, todayIn } from "@/lib/dates";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { registerUser } from "@/server/services/users";
import { createCompany } from "@/server/services/companies";
import { acceptInvitation, createInvitation } from "@/server/services/members";
import { archiveProject, createProject } from "@/server/services/projects";
import { createTask, listTasks, updateTaskStatus } from "@/server/services/tasks";
import { getDashboard } from "@/server/services/dashboard";

const run = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `${n}-${run}@test.example`;
const mk = async (n: string) => (await registerUser({ name: n, email: email(n), password: "correct-horse-battery" })).id;

let owner: string, worker: string, outsider: string;
let acme: string, globex: string;
let pActive: string, pPlanned: string, pArchived: string;
const t: Record<string, string> = {};
const today = todayIn("Europe/Skopje"); // default company time zone
const past = addDays(today, -5), soon = addDays(today, 3), later = addDays(today, 30);

beforeAll(async () => {
  [owner, worker, outsider] = (await Promise.all(["owner", "worker", "outsider"].map(mk))) as [string, string, string];
  acme = (await createCompany(owner, { name: "Acme Build" })).id;
  globex = (await createCompany(outsider, { name: "Globex Civil" })).id;
  const { token } = await createInvitation(owner, acme, { email: email("worker"), role: "WORKER" });
  await acceptInvitation(worker, token);

  pActive = (await createProject(owner, acme, { name: "Active A", status: "ACTIVE", targetEndDate: later })).id;
  pPlanned = (await createProject(owner, acme, { name: "Planned B", status: "PLANNED" })).id;
  pArchived = (await createProject(owner, acme, { name: "Archived C", status: "ACTIVE" })).id;

  const mkTask = async (key: string, project: string, input: Record<string, unknown>) => { t[key] = (await createTask(owner, acme, project, { title: key, ...input })).id; };
  await mkTask("overdueOpen", pActive, { dueDate: past, assigneeId: worker, priority: "URGENT" });
  await mkTask("overdueDone", pActive, { dueDate: past });
  await updateTaskStatus(owner, acme, t.overdueDone!, "DONE");
  await mkTask("blocked", pActive, { dueDate: later });
  await updateTaskStatus(owner, acme, t.blocked!, "BLOCKED");
  await mkTask("dueSoon", pPlanned, { dueDate: soon, assigneeId: worker });
  await mkTask("dueToday", pPlanned, { dueDate: today });
  await mkTask("farFuture", pActive, { dueDate: later });
  await mkTask("undated", pActive, {});
  await mkTask("archivedOverdue", pArchived, { dueDate: past });
  await archiveProject(owner, acme, pArchived);

  await createTask(outsider, globex, (await createProject(outsider, globex, { name: "Globex P", status: "ACTIVE" })).id, { title: "Globex overdue", dueDate: past });
});

afterAll(async () => {
  await db.delete(companies).where(inArray(companies.id, [acme, globex]));
  await db.delete(users).where(inArray(users.id, [owner, worker, outsider]));
});

describe("dashboard figures", () => {
  it("counts exactly the expected tasks and projects", async () => {
    const d = await getDashboard(owner, acme);
    // open: overdueOpen, blocked, dueSoon, dueToday, farFuture, undated (done + archived-project task excluded)
    expect(d.kpis).toEqual({ activeProjects: 1, openTasks: 6, overdueTasks: 1, blockedTasks: 1, dueSoonTasks: 2 });
  });
  it("matches what the linked task lists show", async () => {
    const d = await getDashboard(owner, acme);
    expect((await listTasks(owner, acme, {})).total).toBe(d.kpis.openTasks);
    expect((await listTasks(owner, acme, { overdue: true })).total).toBe(d.kpis.overdueTasks);
    expect((await listTasks(owner, acme, { status: "BLOCKED" })).total).toBe(d.kpis.blockedTasks);
    expect((await listTasks(owner, acme, { dueWithinDays: 7 })).total).toBe(d.kpis.dueSoonTasks);
  });
  it("fills the lists with the right tasks", async () => {
    const d = await getDashboard(owner, acme);
    expect(d.overdue.map((r) => r.task.id)).toEqual([t.overdueOpen]);
    expect(d.overdue[0]!.overdue).toBe(true);
    expect(d.blocked.map((r) => r.task.id)).toEqual([t.blocked]);
    expect(d.dueSoon.map((r) => r.task.id)).toEqual([t.dueToday, t.dueSoon]); // soonest first
  });
  it("keeps the company dashboard away from field workers (server-side)", async () => {
    await expect(getDashboard(worker, acme)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getDashboard(owner, acme)).mine).toHaveLength(0);
  });
  it("lists only active projects with per-project task counts", async () => {
    const { activeProjects } = await getDashboard(owner, acme);
    expect(activeProjects).toHaveLength(1);
    expect(activeProjects[0]).toMatchObject({ id: pActive, openTasks: 4, overdueTasks: 1 }); // overdueOpen, blocked, farFuture, undated
  });
  it("hides tasks of archived projects from company-wide views but not the project's own list", async () => {
    expect((await listTasks(owner, acme, { status: "all" })).items.some((i) => i.task.id === t.archivedOverdue)).toBe(false);
    expect((await listTasks(owner, acme, { projectId: pArchived, status: "all" })).items.map((i) => i.task.id)).toEqual([t.archivedOverdue]);
  });
});

describe("dashboard isolation", () => {
  it("rejects non-members", async () => {
    await expect(getDashboard(outsider, acme)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getDashboard(owner, globex)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("never mixes in another company's data", async () => {
    const a = await getDashboard(owner, acme);
    const g = await getDashboard(outsider, globex);
    expect(g.kpis).toMatchObject({ activeProjects: 1, openTasks: 1, overdueTasks: 1 });
    expect(g.overdue.map((r) => r.task.title)).toEqual(["Globex overdue"]);
    expect(a.overdue.some((r) => r.task.title === "Globex overdue")).toBe(false);
    expect(a.recent.every((e) => e.projectName !== "Globex P")).toBe(true);
  });
});

describe("recent activity", () => {
  it("returns at most 10 events, newest first, all from this company", async () => {
    const { recent } = await getDashboard(owner, acme);
    expect(recent.length).toBe(10);
    const times = recent.map((e) => e.createdAt.getTime());
    expect(times).toEqual([...times].sort((x, y) => y - x));
    expect(recent.every((e) => e.actorName !== null)).toBe(true);
    expect(recent.some((e) => (e.metadata as { title?: string } | null)?.title === "Globex overdue")).toBe(false);
  });
});

describe("addDays", () => {
  it("handles month and year boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("formatDateTimeIn", () => {
  it("shows the same instant in the company time zone", () => {
    const at = new Date("2026-11-30T23:30:00Z");
    expect(formatDateTimeIn(at, "UTC")).toBe("2026-11-30 23:30");
    expect(formatDateTimeIn(at, "Europe/Skopje")).toBe("2026-12-01 00:30"); // UTC+1 in winter, crosses midnight
  });
  it("exposes the company time zone on the dashboard", async () => {
    expect((await getDashboard(owner, acme)).timeZone).toBe("Europe/Skopje");
  });
});
