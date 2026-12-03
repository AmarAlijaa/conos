import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, companies, projects, users } from "@/db/schema";
import { registerUser } from "@/server/services/users";
import { createCompany } from "@/server/services/companies";
import { acceptInvitation, createInvitation } from "@/server/services/members";
import {
  archiveProject, createProject, getProject, getProjectActivity, listProjects, restoreProject, updateProject,
} from "@/server/services/projects";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";

const run = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `${n}-${run}@test.example`;
const mk = async (n: string) => (await registerUser({ name: n, email: email(n), password: "correct-horse-battery" })).id;
const base = { name: "Riverside Villas" };

let owner: string, admin: string, pm: string, pm2: string, member: string, outsider: string;
let acme: string, globex: string;

async function join(companyId: string, inviter: string, userKey: string, userId: string, role: "MANAGER" | "SUPERVISOR" | "WORKER") {
  const { token } = await createInvitation(inviter, companyId, { email: email(userKey), role });
  await acceptInvitation(userId, token);
}

beforeAll(async () => {
  [owner, admin, pm, pm2, member, outsider] = (await Promise.all(["owner", "admin", "pm", "pm2", "member", "outsider"].map(mk))) as [string, string, string, string, string, string];
  acme = (await createCompany(owner, { name: "Acme Build" })).id;
  globex = (await createCompany(outsider, { name: "Globex Civil" })).id;
  await join(acme, owner, "admin", admin, "MANAGER");
  await join(acme, owner, "pm", pm, "SUPERVISOR");
  await join(acme, owner, "pm2", pm2, "SUPERVISOR");
  await join(acme, owner, "member", member, "WORKER");
});

afterAll(async () => {
  await db.delete(companies).where(inArray(companies.id, [acme, globex]));
  await db.delete(users).where(inArray(users.id, [owner, admin, pm, pm2, member, outsider]));
});

describe("project creation and validation", () => {
  it("lets owner/admin/PM create but not plain members", async () => {
    await expect(createProject(owner, acme, base)).resolves.toBeTruthy();
    await expect(createProject(admin, acme, { name: "A2" })).resolves.toBeTruthy();
    await expect(createProject(pm, acme, { name: "A3" })).resolves.toBeTruthy();
    await expect(createProject(member, acme, { name: "A4" })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("rejects bad dates, bad budgets and a missing name", async () => {
    await expect(createProject(owner, acme, { name: "x", startDate: "2026-05-02", targetEndDate: "2026-05-01" })).rejects.toThrow();
    await expect(createProject(owner, acme, { name: "x", startDate: "2026-02-31" })).rejects.toThrow();
    await expect(createProject(owner, acme, { name: "x", budget: "12.345", currency: "EUR" })).rejects.toThrow();
    await expect(createProject(owner, acme, { name: "x", budget: "-5", currency: "EUR" })).rejects.toThrow();
    await expect(createProject(owner, acme, { name: "  " })).rejects.toThrow();
  });
  it("stores money as an exact decimal string and falls back to the company currency", async () => {
    const p = await createProject(owner, acme, { name: "Budgeted", budget: "1234.50", currency: "MKD" });
    expect(p.budget).toBe("1234.50");
    expect(p.currency).toBe("MKD");
    const q = await createProject(owner, acme, { name: "Default cur", budget: "99999999.99" });
    expect(q.budget).toBe("99999999.99");
    expect(q.currency).toBe("EUR");
  });
  it("keeps project codes unique per company but reusable across companies", async () => {
    await createProject(owner, acme, { name: "Coded", code: "RV-001" });
    await expect(createProject(owner, acme, { name: "Dup", code: "RV-001" })).rejects.toBeInstanceOf(ConflictError);
    await expect(createProject(outsider, globex, { name: "Other tenant", code: "RV-001" })).resolves.toBeTruthy();
  });
  it("only accepts active members of the same company as project manager", async () => {
    await expect(createProject(owner, acme, { name: "x", managerId: outsider })).rejects.toBeInstanceOf(ValidationError);
    await expect(createProject(owner, acme, { name: "Managed", managerId: pm })).resolves.toMatchObject({ managerId: pm });
  });
});

describe("tenant isolation for projects", () => {
  let globexProject: string, acmeProject: string;
  beforeAll(async () => {
    globexProject = (await createProject(outsider, globex, { name: "Globex Tower" })).id;
    acmeProject = (await createProject(owner, acme, { name: "Isolated Acme" })).id;
  });
  it("hides other companies' projects from get, update, archive and activity", async () => {
    await expect(getProject(owner, globex, globexProject)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateProject(owner, globex, globexProject, base)).rejects.toBeInstanceOf(NotFoundError);
    await expect(archiveProject(owner, globex, globexProject)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getProjectActivity(owner, globex, globexProject)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listProjects(owner, globex)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("does not let a project id be reached through the wrong company id", async () => {
    // outsider is a member of globex, but this project belongs to acme
    await expect(getProject(outsider, globex, acmeProject)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateProject(outsider, globex, acmeProject, base)).rejects.toBeInstanceOf(NotFoundError);
    await expect(archiveProject(outsider, globex, acmeProject)).rejects.toBeInstanceOf(NotFoundError);
    const [still] = await db.select().from(projects).where(eq(projects.id, acmeProject));
    expect(still!.status).toBe("PLANNED");
  });
  it("lists only the caller's company projects", async () => {
    const { items } = await listProjects(owner, acme);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.project.companyId === acme)).toBe(true);
  });
});

describe("editing permissions", () => {
  let managed: string;
  beforeAll(async () => { managed = (await createProject(owner, acme, { name: "PM owned", managerId: pm })).id; });

  it("lets the assigned PM and admins edit; other PMs and members cannot", async () => {
    await expect(updateProject(pm, acme, managed, { name: "PM owned v2", managerId: pm })).resolves.toMatchObject({ name: "PM owned v2" });
    await expect(updateProject(admin, acme, managed, { name: "Admin edit", managerId: pm })).resolves.toBeTruthy();
    await expect(updateProject(pm2, acme, managed, { name: "nope" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(updateProject(member, acme, managed, { name: "nope" })).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("reports edit/archive flags that match enforcement", async () => {
    expect(await getProject(pm, acme, managed)).toMatchObject({ canEdit: true, canArchive: false });
    expect(await getProject(pm2, acme, managed)).toMatchObject({ canEdit: false, canArchive: false });
    expect(await getProject(admin, acme, managed)).toMatchObject({ canEdit: true, canArchive: true });
    expect(await getProject(member, acme, managed)).toMatchObject({ canEdit: false });
  });
  it("only owner/admin can archive", async () => {
    await expect(archiveProject(pm, acme, managed)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(archiveProject(member, acme, managed)).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("archive, restore and activity", () => {
  it("archives out of the default list, blocks edits, and restores the previous status", async () => {
    const p = await createProject(owner, acme, { name: "Lifecycle", status: "ACTIVE" });
    await archiveProject(admin, acme, p.id);
    expect((await listProjects(owner, acme)).items.some((i) => i.project.id === p.id)).toBe(false);
    expect((await listProjects(owner, acme, { status: "ARCHIVED" })).items.some((i) => i.project.id === p.id)).toBe(true);
    await expect(updateProject(owner, acme, p.id, { name: "edit while archived" })).rejects.toBeInstanceOf(ConflictError);
    await restoreProject(admin, acme, p.id);
    expect((await getProject(owner, acme, p.id)).project.status).toBe("ACTIVE");
  });
  it("records who did what, with changed field names only", async () => {
    const p = await createProject(owner, acme, { name: "Audited" });
    await updateProject(owner, acme, p.id, { name: "Audited", location: "Skopje" });
    await updateProject(owner, acme, p.id, { name: "Audited", location: "Skopje" }); // no-op: no event
    await archiveProject(owner, acme, p.id);
    const events = await getProjectActivity(admin, acme, p.id);
    expect(events.map((e) => e.action).sort()).toEqual(["project.archived", "project.created", "project.updated"]);
    const updated = events.find((e) => e.action === "project.updated")!;
    expect(updated.metadata).toEqual({ fields: ["location"] });
    expect(updated.actorName).toBe("owner");
    const stored = await db.select().from(activityEvents).where(and(eq(activityEvents.entityId, p.id)));
    expect(stored.every((e) => e.companyId === acme)).toBe(true);
  });
  it("filters by search text and treats % and _ literally", async () => {
    await createProject(owner, acme, { name: "100% Concrete_Works" });
    expect((await listProjects(owner, acme, { q: "100%" })).items).toHaveLength(1);
    expect((await listProjects(owner, acme, { q: "%" })).items).toHaveLength(1);
  });
});
