import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, companies, taskComments, tasks, users } from "@/db/schema";
import { todayIn } from "@/lib/dates";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { registerUser } from "@/server/services/users";
import { createCompany } from "@/server/services/companies";
import { acceptInvitation, createInvitation } from "@/server/services/members";
import { archiveProject, createProject, getProjectActivity } from "@/server/services/projects";
import { addComment, createTask, deleteTask, getTask, listComments, listTasks, updateTask, updateTaskStatus } from "@/server/services/tasks";

const run = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `${n}-${run}@test.example`;
const mk = async (n: string) => (await registerUser({ name: n, email: email(n), password: "correct-horse-battery" })).id;

let owner: string, admin: string, pm: string, pm2: string, worker: string, other: string, outsider: string;
let acme: string, globex: string, proj: string, pmProj: string, globexProj: string;

async function join(companyId: string, inviter: string, key: string, userId: string, role: "MANAGER" | "SUPERVISOR" | "WORKER") {
  const { token } = await createInvitation(inviter, companyId, { email: email(key), role });
  await acceptInvitation(userId, token);
}

beforeAll(async () => {
  [owner, admin, pm, pm2, worker, other, outsider] = (await Promise.all(["owner", "admin", "pm", "pm2", "worker", "other", "outsider"].map(mk))) as [string, string, string, string, string, string, string];
  acme = (await createCompany(owner, { name: "Acme Build" })).id;
  globex = (await createCompany(outsider, { name: "Globex Civil" })).id;
  await join(acme, owner, "admin", admin, "MANAGER");
  await join(acme, owner, "pm", pm, "SUPERVISOR");
  await join(acme, owner, "pm2", pm2, "SUPERVISOR");
  await join(acme, owner, "worker", worker, "WORKER");
  await join(acme, owner, "other", other, "WORKER");
  proj = (await createProject(owner, acme, { name: "Main site" })).id;
  pmProj = (await createProject(owner, acme, { name: "PM site", managerId: pm })).id;
  globexProj = (await createProject(outsider, globex, { name: "Globex site" })).id;
});

afterAll(async () => {
  await db.delete(companies).where(inArray(companies.id, [acme, globex]));
  await db.delete(users).where(inArray(users.id, [owner, admin, pm, pm2, worker, other, outsider]));
});

describe("creating tasks", () => {
  it("owner/admin can create anywhere; a PM only on projects they manage; members never", async () => {
    await expect(createTask(owner, acme, proj, { title: "Pour slab" })).resolves.toBeTruthy();
    await expect(createTask(admin, acme, pmProj, { title: "Check rebar" })).resolves.toBeTruthy();
    await expect(createTask(pm, acme, pmProj, { title: "PM task" })).resolves.toBeTruthy();
    await expect(createTask(pm, acme, proj, { title: "Not mine" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createTask(worker, acme, proj, { title: "Nope" })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("validates input and assignees", async () => {
    await expect(createTask(owner, acme, proj, { title: " " })).rejects.toThrow();
    await expect(createTask(owner, acme, proj, { title: "x", startDate: "2026-06-02", dueDate: "2026-06-01" })).rejects.toThrow();
    await expect(createTask(owner, acme, proj, { title: "x", priority: "SOON" })).rejects.toThrow();
    await expect(createTask(owner, acme, proj, { title: "x", assigneeId: outsider })).rejects.toBeInstanceOf(ValidationError);
  });
  it("blocks changes on archived projects", async () => {
    const p = (await createProject(owner, acme, { name: "To archive" })).id;
    const t = await createTask(owner, acme, p, { title: "before archive" });
    await archiveProject(owner, acme, p);
    await expect(createTask(owner, acme, p, { title: "after" })).rejects.toBeInstanceOf(ConflictError);
    await expect(updateTaskStatus(owner, acme, t.id, "DONE")).rejects.toBeInstanceOf(ConflictError);
    await expect(addComment(owner, acme, t.id, { body: "hi" })).rejects.toBeInstanceOf(ConflictError);
    expect(await getTask(owner, acme, t.id)).toMatchObject({ canManage: false, canChangeStatus: false, canComment: false });
  });
});

describe("tenant isolation for tasks", () => {
  let acmeTask: string, globexTask: string;
  beforeAll(async () => {
    acmeTask = (await createTask(owner, acme, proj, { title: "Acme secret" })).id;
    globexTask = (await createTask(outsider, globex, globexProj, { title: "Globex secret" })).id;
  });
  it("hides other companies' tasks from every operation", async () => {
    await expect(getTask(owner, globex, globexTask)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateTask(owner, globex, globexTask, { title: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateTaskStatus(owner, globex, globexTask, "DONE")).rejects.toBeInstanceOf(NotFoundError);
    await expect(addComment(owner, globex, globexTask, { body: "x" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(listComments(owner, globex, globexTask)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteTask(owner, globex, globexTask)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listTasks(owner, globex)).rejects.toBeInstanceOf(NotFoundError);
    await expect(createTask(owner, globex, globexProj, { title: "x" })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("cannot reach a task through the wrong company or project id", async () => {
    await expect(getTask(outsider, globex, acmeTask)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteTask(outsider, globex, acmeTask)).rejects.toBeInstanceOf(NotFoundError);
    await expect(createTask(owner, acme, globexProj, { title: "smuggled" })).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.select().from(tasks).where(eq(tasks.id, acmeTask))).toHaveLength(1);
  });
  it("lists only this company's tasks, even when filtering by a foreign project id", async () => {
    const { items } = await listTasks(owner, acme, { status: "all" });
    expect(items.every((i) => i.task.companyId === acme)).toBe(true);
    expect((await listTasks(owner, acme, { projectId: globexProj, status: "all" })).items).toHaveLength(0);
  });
  it("is enforced by the database too: a task cannot link a project from another company", async () => {
    await expect(db.insert(tasks).values({ companyId: acme, projectId: globexProj, title: "x", creatorId: owner })).rejects.toThrow();
    await expect(db.insert(taskComments).values({ companyId: acme, taskId: globexTask, authorId: owner, body: "x" })).rejects.toThrow();
  });
});

describe("assignment, status and completion", () => {
  let taskId: string;
  beforeAll(async () => { taskId = (await createTask(owner, acme, proj, { title: "Install windows", assigneeId: worker })).id; });

  it("lets the assignee change status but not edit fields; unrelated members cannot do either", async () => {
    await expect(updateTaskStatus(worker, acme, taskId, "IN_PROGRESS")).resolves.toMatchObject({ status: "IN_PROGRESS" });
    await expect(updateTask(worker, acme, taskId, { title: "renamed", assigneeId: worker })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateTaskStatus(other, acme, taskId, "DONE")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateTaskStatus(pm2, acme, taskId, "DONE")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteTask(worker, acme, taskId)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("records completion time and actor, and clears them on reopen", async () => {
    const done = await updateTaskStatus(worker, acme, taskId, "DONE");
    expect(done.completedAt).toBeInstanceOf(Date);
    expect(done.completedBy).toBe(worker);
    expect((await getTask(owner, acme, taskId)).completedByName).toBe("worker");
    const reopened = await updateTaskStatus(owner, acme, taskId, "BLOCKED");
    expect(reopened.completedAt).toBeNull();
    expect(reopened.completedBy).toBeNull();
  });
  it("rejects invalid status values and enforces done/completed consistency in the DB", async () => {
    await expect(updateTaskStatus(owner, acme, taskId, "FINISHED")).rejects.toThrow();
    await expect(db.update(tasks).set({ status: "DONE" }).where(eq(tasks.id, taskId))).rejects.toThrow();
  });
  it("lets managers reassign, and only to active members", async () => {
    await expect(updateTask(pm, acme, taskId, { title: "Install windows", assigneeId: other })).rejects.toBeInstanceOf(ForbiddenError); // pm doesn't manage proj
    await expect(updateTask(admin, acme, taskId, { title: "Install windows", assigneeId: other })).resolves.toMatchObject({ assigneeId: other });
    await expect(updateTask(admin, acme, taskId, { title: "Install windows", assigneeId: outsider })).rejects.toBeInstanceOf(ValidationError);
  });
  it("audits status changes, assignment and project activity", async () => {
    const events = await db.select().from(activityEvents).where(eq(activityEvents.entityId, taskId));
    const actions = events.map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["task.created", "task.assigned", "task.status_changed"]));
    const change = events.find((e) => e.action === "task.status_changed")!;
    expect(change.metadata).toMatchObject({ from: "TODO", to: "IN_PROGRESS" });
    expect(events.every((e) => e.companyId === acme)).toBe(true);
    const projectFeed = await getProjectActivity(owner, acme, proj);
    expect(projectFeed.some((e) => e.action === "task.status_changed")).toBe(true);
  });
});

describe("comments", () => {
  let taskId: string;
  beforeAll(async () => { taskId = (await createTask(owner, acme, proj, { title: "Discuss" })).id; });
  it("lets any member comment, trims text, rejects empty, lists in order", async () => {
    await addComment(worker, acme, taskId, { body: "  On it  " });
    await addComment(owner, acme, taskId, { body: "Thanks" });
    await expect(addComment(owner, acme, taskId, { body: "   " })).rejects.toThrow();
    const list = await listComments(other, acme, taskId);
    expect(list.map((c) => [c.authorName, c.body])).toEqual([["worker", "On it"], ["owner", "Thanks"]]);
  });
  it("keeps outsiders out", async () => {
    await expect(addComment(outsider, acme, taskId, { body: "hi" })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("listing and filters", () => {
  const past = "2000-01-01";
  let overdueId: string, doneId: string;
  beforeAll(async () => {
    overdueId = (await createTask(owner, acme, pmProj, { title: "Overdue one", dueDate: past, assigneeId: pm, priority: "URGENT" })).id;
    doneId = (await createTask(owner, acme, pmProj, { title: "Finished overdue", dueDate: past, assigneeId: pm })).id;
    await updateTaskStatus(owner, acme, doneId, "DONE");
    await createTask(owner, acme, pmProj, { title: "Future", dueDate: "2999-01-01" });
  });
  it("defaults to open tasks and supports done/all", async () => {
    const open = await listTasks(owner, acme, { projectId: pmProj });
    expect(open.items.some((i) => i.task.id === doneId)).toBe(false);
    expect((await listTasks(owner, acme, { projectId: pmProj, status: "DONE" })).items.map((i) => i.task.id)).toEqual([doneId]);
    expect((await listTasks(owner, acme, { projectId: pmProj, status: "all" })).items.some((i) => i.task.id === doneId)).toBe(true);
  });
  it("finds overdue tasks and excludes completed ones", async () => {
    const { items } = await listTasks(owner, acme, { overdue: true, status: "all" });
    expect(items.some((i) => i.task.id === overdueId && i.overdue)).toBe(true);
    expect(items.some((i) => i.task.id === doneId)).toBe(false);
  });
  it("filters by assignee, unassigned and priority", async () => {
    expect((await listTasks(owner, acme, { assigneeId: pm, status: "all" })).items.every((i) => i.task.assigneeId === pm)).toBe(true);
    expect((await listTasks(owner, acme, { assigneeId: "unassigned" })).items.every((i) => i.task.assigneeId === null)).toBe(true);
    expect((await listTasks(owner, acme, { priority: "URGENT" })).items.map((i) => i.task.id)).toContain(overdueId);
  });
  it("orders by due date with undated tasks last", async () => {
    const dues = (await listTasks(owner, acme, { projectId: pmProj, status: "all" })).items.map((i) => i.task.dueDate);
    const dated = dues.filter((d): d is string => d !== null);
    expect(dated).toEqual([...dated].sort());
    expect(dues.indexOf(null)).toBeGreaterThan(dues.lastIndexOf(dated[dated.length - 1]!));
  });
});

describe("deleting and dates", () => {
  it("lets managers delete, cascades comments, keeps the audit record", async () => {
    const t = await createTask(owner, acme, proj, { title: "Temporary" });
    await addComment(owner, acme, t.id, { body: "bye" });
    await deleteTask(admin, acme, t.id);
    await expect(getTask(owner, acme, t.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.select().from(taskComments).where(eq(taskComments.taskId, t.id))).toHaveLength(0);
    const ev = await db.select().from(activityEvents).where(eq(activityEvents.entityId, t.id));
    expect(ev.map((e) => e.action)).toContain("task.deleted");
  });
  it("computes today in the company's time zone", () => {
    const instant = new Date("2026-03-01T23:30:00Z");
    expect(todayIn("UTC", instant)).toBe("2026-03-01");
    expect(todayIn("Europe/Skopje", instant)).toBe("2026-03-02");
  });
});
