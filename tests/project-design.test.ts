import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, companies, memberships, projectMembers, users } from "@/db/schema";
import { CURRENCIES, isCurrencyCode } from "@/lib/currencies";
import { addDays, todayIn } from "@/lib/dates";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { formatDate } from "@/lib/i18n";
import { registerUser } from "@/server/services/users";
import { createCompany, updateCompanySettings } from "@/server/services/companies";
import { acceptInvitation, createInvitation, deactivateMember } from "@/server/services/members";
import { archiveProject, createProject, getProjectHealth, getProjectTeam, listProjects, updateProject } from "@/server/services/projects";
import { createTask, listTasks, updateTaskStatus } from "@/server/services/tasks";
import { createExpense } from "@/server/services/expenses";

const run = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `${n}-${run}@test.example`;
const mk = async (n: string) => (await registerUser({ name: n, email: email(n), password: "correct-horse-battery" })).id;
const today = todayIn("Europe/Skopje");

let owner: string, pm: string, member: string, gone: string, outsider: string;
let acme: string, globex: string;
let pZed: string, pAlpha: string, pMid: string, pGlobex: string;

async function join(key: string, id: string, role: "SUPERVISOR" | "WORKER") {
  await acceptInvitation(id, (await createInvitation(owner, acme, { email: email(key), role })).token);
}

beforeAll(async () => {
  [owner, pm, member, gone, outsider] = (await Promise.all(["owner", "pm", "member", "gone", "outsider"].map(mk))) as [string, string, string, string, string];
  acme = (await createCompany(owner, { name: "Acme Build" })).id;
  globex = (await createCompany(outsider, { name: "Globex" })).id;
  await join("pm", pm, "SUPERVISOR");
  await join("member", member, "WORKER");
  await join("gone", gone, "WORKER");
  await deactivateMember(owner, acme, gone);
  pZed = (await createProject(owner, acme, { name: "Zed", status: "ACTIVE", targetEndDate: addDays(today, 90), managerId: pm })).id;
  pAlpha = (await createProject(owner, acme, { name: "Alpha", status: "PLANNED" })).id; // no end date
  pMid = (await createProject(owner, acme, { name: "Mid", status: "COMPLETED", targetEndDate: addDays(today, 10) })).id;
  pGlobex = (await createProject(outsider, globex, { name: "Globex P" })).id;
});
afterAll(async () => {
  await db.delete(companies).where(inArray(companies.id, [acme, globex]));
  await db.delete(users).where(inArray(users.id, [owner, pm, member, gone, outsider]));
});

describe("project team", () => {
  it("is set on create, replaced on edit, and untouched when not sent", async () => {
    const p = await createProject(owner, acme, { name: "Teamed", teamIds: [pm, member, pm] }); // duplicate ignored
    expect((await getProjectTeam(owner, acme, p.id)).map((t) => t.name).sort()).toEqual(["member", "pm"]);
    await updateProject(owner, acme, p.id, { name: "Teamed", teamIds: [member] });
    expect((await getProjectTeam(owner, acme, p.id)).map((t) => t.name)).toEqual(["member"]);
    await updateProject(owner, acme, p.id, { name: "Teamed renamed" }); // no teamIds → unchanged
    expect(await getProjectTeam(owner, acme, p.id)).toHaveLength(1);
    await updateProject(owner, acme, p.id, { name: "Teamed renamed", teamIds: [] });
    expect(await getProjectTeam(owner, acme, p.id)).toHaveLength(0);
    const ev = await db.select().from(activityEvents).where(and(eq(activityEvents.entityId, p.id), eq(activityEvents.action, "project.team_updated")));
    expect(ev.map((e) => e.metadata)).toEqual(expect.arrayContaining([{ added: 2, removed: 0 }, { added: 0, removed: 1 }]));
  });
  it("only accepts active members of the same company, and rolls back otherwise", async () => {
    await expect(createProject(owner, acme, { name: "Bad team A", teamIds: [outsider] })).rejects.toBeInstanceOf(ValidationError);
    await expect(createProject(owner, acme, { name: "Bad team B", teamIds: [gone] })).rejects.toBeInstanceOf(ValidationError);
    await expect(createProject(owner, acme, { name: "Bad team C", teamIds: ["not-a-uuid"] })).rejects.toThrow();
    const names = (await listProjects(owner, acme, { q: "Bad team" })).items;
    expect(names).toHaveLength(0); // failed creates left nothing behind
  });
  it("follows existing edit rights: managing PM yes, member no, outsider can't see it", async () => {
    await updateProject(pm, acme, pZed, { name: "Zed", status: "ACTIVE", managerId: pm, targetEndDate: addDays(today, 90), teamIds: [member] });
    expect(await getProjectTeam(member, acme, pZed)).toHaveLength(1);
    await expect(updateProject(member, acme, pZed, { name: "Zed", teamIds: [] })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getProjectTeam(outsider, globex, pZed)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getProjectTeam(outsider, acme, pZed)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("can't be changed on archived projects, and the DB blocks cross-company rows", async () => {
    const p = await createProject(owner, acme, { name: "Arch", teamIds: [member] });
    await archiveProject(owner, acme, p.id);
    await expect(updateProject(owner, acme, p.id, { name: "Arch", teamIds: [] })).rejects.toThrow("Restore");
    expect(await getProjectTeam(owner, acme, p.id)).toHaveLength(1);
    await expect(db.insert(projectMembers).values({ companyId: globex, projectId: pZed, userId: outsider })).rejects.toThrow();
    expect((await db.select().from(memberships).where(eq(memberships.userId, gone)))[0]?.status).toBe("DEACTIVATED");
  });
});

describe("projects list: 'My projects' and sorting", () => {
  it("'mine' means managed or on the team", async () => {
    const mineMember = (await listProjects(member, acme, { mine: true })).items.map((i) => i.project.id);
    expect(mineMember).toContain(pZed); // on the team
    expect(mineMember).not.toContain(pAlpha);
    const minePm = (await listProjects(pm, acme, { mine: true })).items.map((i) => i.project.id);
    expect(minePm).toContain(pZed); // manager
    expect(minePm).not.toContain(pMid);
  });
  it("sorts by name, target end date (blank last) and status", async () => {
    const ids = async (sort: "name" | "due" | "status") => (await listProjects(owner, acme, { sort, q: "" })).items.map((i) => i.project.name).filter((n) => ["Alpha", "Mid", "Zed"].includes(n));
    expect(await ids("name")).toEqual(["Alpha", "Mid", "Zed"]);
    expect(await ids("due")).toEqual(["Mid", "Zed", "Alpha"]); // soonest first, no date last
    expect(await ids("status")).toEqual(["Alpha", "Zed", "Mid"]); // PLANNED, ACTIVE, COMPLETED
  });
});

describe("project health and list counts", () => {
  it("counts open, overdue, blocked, done and the next deadline per project", async () => {
    const mkTask = async (p: string, input: Record<string, unknown>) => (await createTask(owner, acme, p, { title: "t", ...input })).id;
    await mkTask(pZed, { dueDate: addDays(today, -3) });                       // overdue
    const blocked = await mkTask(pZed, { dueDate: addDays(today, 20) });
    await updateTaskStatus(owner, acme, blocked, "BLOCKED");
    await mkTask(pZed, { dueDate: addDays(today, 5) });                        // next deadline
    const done = await mkTask(pZed, { dueDate: addDays(today, -9) });
    await updateTaskStatus(owner, acme, done, "DONE");
    await mkTask(pZed, {});                                                    // undated
    const h = await getProjectHealth(owner, acme, pZed);
    expect(h).toEqual({ open: 4, overdue: 1, blocked: 1, done: 1, nextDue: addDays(today, 5) });
    expect(await getProjectHealth(owner, acme, pAlpha)).toEqual({ open: 0, overdue: 0, blocked: 0, done: 0, nextDue: null });
    const row = (await listProjects(owner, acme, { q: "Zed" })).items.find((i) => i.project.id === pZed);
    expect(row?.stats).toEqual(h);
    // consistent with what the linked task lists show
    expect((await listTasks(owner, acme, { projectId: pZed, overdue: true })).total).toBe(h.overdue);
    expect((await listTasks(owner, acme, { projectId: pZed, status: "BLOCKED" })).total).toBe(h.blocked);
    expect((await listTasks(owner, acme, { projectId: pZed })).total).toBe(h.open);
  });
  it("never reveals another company's project", async () => {
    await expect(getProjectHealth(outsider, globex, pZed)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getProjectHealth(outsider, acme, pZed)).rejects.toBeInstanceOf(NotFoundError);
    expect((await getProjectHealth(outsider, globex, pGlobex)).open).toBe(0);
  });
});

describe("currency list and date display", () => {
  it("rejects typos instead of creating a separate total", async () => {
    expect(isCurrencyCode("MKD")).toBe(true);
    expect(CURRENCIES.length).toBeGreaterThan(30);
    await expect(createProject(owner, acme, { name: "Typo", budget: "10", currency: "EUU" })).rejects.toThrow();
    await expect(createExpense(owner, acme, pZed, { amount: "1", currency: "EUU", category: "OTHER", transactionDate: today })).rejects.toThrow();
    await expect(updateCompanySettings(owner, acme, { name: "Acme", timezone: "Europe/Skopje", defaultCurrency: "XXX" })).rejects.toThrow();
    await expect(createCompany(owner, { name: "Typo Co", defaultCurrency: "EUU" })).rejects.toThrow();
    await expect(createExpense(owner, acme, pZed, { amount: "1", currency: "mkd", category: "OTHER", transactionDate: today })).resolves.toMatchObject({ currency: "MKD" });
  });
  it("formats calendar dates without time-zone drift", () => {
    expect(formatDate("2026-12-01")).toBe("1 Dec 2026");
    expect(formatDate("2026-01-31", "en-US")).toBe("Jan 31, 2026");
    expect(formatDate("garbage")).toBe("garbage");
  });
});
