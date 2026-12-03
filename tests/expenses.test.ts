import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, companies, expenses, users } from "@/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { registerUser } from "@/server/services/users";
import { createCompany } from "@/server/services/companies";
import { acceptInvitation, createInvitation } from "@/server/services/members";
import { archiveProject, createProject, getProject, getProjectActivity, restoreProject } from "@/server/services/projects";
import { getDashboard } from "@/server/services/dashboard";
import { createExpense, getCompanyCostSummary, getExpense, getProjectCostSummary, listExpenses, updateExpense, voidExpense } from "@/server/services/expenses";

const run = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `${n}-${run}@test.example`;
const mk = async (n: string) => (await registerUser({ name: n, email: email(n), password: "correct-horse-battery" })).id;
const exp = (o: Record<string, unknown> = {}) => ({ amount: "100.00", currency: "EUR", category: "MATERIALS", transactionDate: "2026-11-20", ...o });

let owner: string, admin: string, pm: string, member: string, outsider: string;
let acme: string, globex: string;
let pManaged: string, pOther: string, pBudget: string, pGlobex: string;

async function join(userKey: string, userId: string, role: "MANAGER" | "SUPERVISOR" | "WORKER") {
  const { token } = await createInvitation(owner, acme, { email: email(userKey), role });
  await acceptInvitation(userId, token);
}

beforeAll(async () => {
  [owner, admin, pm, member, outsider] = (await Promise.all(["owner", "admin", "pm", "member", "outsider"].map(mk))) as [string, string, string, string, string];
  acme = (await createCompany(owner, { name: "Acme Build" })).id;
  globex = (await createCompany(outsider, { name: "Globex Civil" })).id;
  await join("admin", admin, "MANAGER");
  await join("pm", pm, "SUPERVISOR");
  await join("member", member, "WORKER");
  pManaged = (await createProject(owner, acme, { name: "Managed", status: "ACTIVE", managerId: pm })).id;
  pOther = (await createProject(owner, acme, { name: "Other", status: "ACTIVE" })).id;
  pBudget = (await createProject(owner, acme, { name: "Budgeted", status: "ACTIVE", budget: "1000", currency: "EUR" })).id;
  pGlobex = (await createProject(outsider, globex, { name: "Globex P", status: "ACTIVE" })).id;
});

afterAll(async () => {
  await db.delete(companies).where(inArray(companies.id, [acme, globex]));
  await db.delete(users).where(inArray(users.id, [owner, admin, pm, member, outsider]));
});

describe("validation and decimal safety", () => {
  it.each([["-5"], ["0"], ["0.00"], ["1.234"], ["abc"], ["1e3"], [""], ["1,000"], ["9999999999999"]])("rejects amount %j", async (amount) => {
    await expect(createExpense(owner, acme, pOther, exp({ amount }))).rejects.toThrow();
  });
  it("rejects bad currency, category and date", async () => {
    await expect(createExpense(owner, acme, pOther, exp({ currency: "EURO" }))).rejects.toThrow();
    await expect(createExpense(owner, acme, pOther, exp({ category: "LUNCH" }))).rejects.toThrow();
    await expect(createExpense(owner, acme, pOther, exp({ transactionDate: "2026-02-30" }))).rejects.toThrow();
    await expect(createExpense(owner, acme, pOther, exp({ transactionDate: "" }))).rejects.toThrow();
  });
  it("stores and sums money exactly (no floating point)", async () => {
    await createExpense(owner, acme, pManaged, exp({ amount: "0.10" }));
    await createExpense(owner, acme, pManaged, exp({ amount: "0.20" }));
    await createExpense(owner, acme, pManaged, exp({ amount: "999999999999.99" }));
    const s = await getProjectCostSummary(owner, acme, pManaged);
    expect(s.byCurrency).toEqual([{ currency: "EUR", total: "1000000000000.29", count: 3 }]); // 0.1 + 0.2 + big, exact
  });
  it("keeps currencies separate and never converts", async () => {
    await createExpense(owner, acme, pManaged, exp({ amount: "5000", currency: "mkd" }));
    const s = await getProjectCostSummary(owner, acme, pManaged);
    expect(s.byCurrency.map((c) => [c.currency, c.total])).toEqual([["EUR", "1000000000000.29"], ["MKD", "5000.00"]]);
  });
  it("formats money exactly", () => {
    expect(formatMoney("1234567.5", "EUR")).toBe("1,234,567.50 EUR");
    expect(formatMoney("0.10", "MKD")).toBe("0.10 MKD");
    expect(formatMoney("-1500.00", "EUR")).toBe("-1,500.00 EUR");
  });
});

describe("permissions", () => {
  it("gives members no expense access at all", async () => {
    await expect(createExpense(member, acme, pOther, exp())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listExpenses(member, acme)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getCompanyCostSummary(member, acme)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(getProjectCostSummary(member, acme, pOther)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getProject(member, acme, pOther)).canExpenses).toBe(false);
  });
  it("limits project managers to projects they manage", async () => {
    await expect(createExpense(pm, acme, pOther, exp())).rejects.toBeInstanceOf(ForbiddenError);
    const own = await createExpense(pm, acme, pManaged, exp({ amount: "12.00" }));
    expect(own.createdBy).toBe(pm);
    const foreign = await createExpense(owner, acme, pOther, exp({ amount: "77.00" }));
    const seen = (await listExpenses(pm, acme)).items.map((i) => i.expense.projectId);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((id) => id === pManaged)).toBe(true);
    await expect(getExpense(pm, acme, foreign.id)).rejects.toBeInstanceOf(NotFoundError); // existence not revealed
    await expect(updateExpense(pm, acme, foreign.id, exp())).rejects.toBeInstanceOf(NotFoundError);
    await expect(voidExpense(pm, acme, foreign.id, "nope")).rejects.toBeInstanceOf(NotFoundError);
    await expect(getProjectCostSummary(pm, acme, pOther)).rejects.toBeInstanceOf(NotFoundError);
    const pmTotals = await getCompanyCostSummary(pm, acme);
    expect(pmTotals.find((t) => t.currency === "EUR")?.total).toBe("1000000000012.29"); // managed project only
  });
  it("lets owners and admins see and edit every project's expenses", async () => {
    const e = await createExpense(admin, acme, pOther, exp({ amount: "5.00" }));
    expect((await getExpense(owner, acme, e.id)).expense.id).toBe(e.id);
    expect((await listExpenses(admin, acme)).items.some((i) => i.expense.projectId === pOther)).toBe(true);
  });
});

describe("tenant isolation", () => {
  it("blocks cross-company access by id", async () => {
    await expect(createExpense(outsider, globex, pOther, exp())).rejects.toBeInstanceOf(NotFoundError); // acme project via globex scope
    await expect(createExpense(outsider, acme, pOther, exp())).rejects.toBeInstanceOf(NotFoundError); // not a member
    const e = await createExpense(owner, acme, pOther, exp({ amount: "1.00" }));
    await expect(getExpense(outsider, globex, e.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getExpense(outsider, acme, e.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateExpense(outsider, globex, e.id, exp())).rejects.toBeInstanceOf(NotFoundError);
    await expect(voidExpense(outsider, globex, e.id, "reason")).rejects.toBeInstanceOf(NotFoundError);
    await expect(listExpenses(outsider, acme)).rejects.toBeInstanceOf(NotFoundError);
    expect((await listExpenses(outsider, globex, { projectId: pOther })).items).toHaveLength(0); // foreign project id yields nothing
    await expect(getProjectCostSummary(outsider, globex, pOther)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("is enforced by the database too", async () => {
    await expect(db.insert(expenses).values({ companyId: globex, projectId: pOther, amount: "1.00", currency: "EUR", category: "OTHER", transactionDate: "2026-11-20", createdBy: outsider })).rejects.toThrow(); // composite FK
    await expect(db.insert(expenses).values({ companyId: acme, projectId: pOther, amount: "0", currency: "EUR", category: "OTHER", transactionDate: "2026-11-20", createdBy: owner })).rejects.toThrow(); // amount > 0
  });
});

describe("edit, void and audit trail", () => {
  it("records what changed on edit, and nothing when nothing changed", async () => {
    const e = await createExpense(owner, acme, pOther, exp({ amount: "10.5", vendor: "Beton DOO" }));
    await updateExpense(owner, acme, e.id, exp({ amount: "10.50", vendor: "Beton DOO" })); // numerically equal
    const none = await db.select().from(activityEvents).where(and(eq(activityEvents.entityId, e.id), eq(activityEvents.action, "expense.updated")));
    expect(none).toHaveLength(0);
    const u = await updateExpense(owner, acme, e.id, exp({ amount: "11.25", vendor: "Beton DOO", category: "EQUIPMENT" }));
    expect(u.amount).toBe("11.25");
    const [ev] = await db.select().from(activityEvents).where(and(eq(activityEvents.entityId, e.id), eq(activityEvents.action, "expense.updated")));
    expect(ev?.metadata).toMatchObject({ fields: ["amount", "category"], from: { amount: "10.50", currency: "EUR" }, to: { amount: "11.25", currency: "EUR" } });
  });
  it("voids instead of deleting, requires a reason, excludes from totals, and is idempotent", async () => {
    const e = await createExpense(owner, acme, pBudget, exp({ amount: "250.00" }));
    await expect(voidExpense(owner, acme, e.id, "")).rejects.toThrow();
    const before = (await getProjectCostSummary(owner, acme, pBudget)).budget;
    expect(before?.spent).toBe("250.00");
    await voidExpense(owner, acme, e.id, "Entered twice");
    await voidExpense(owner, acme, e.id, "Entered twice"); // retry-safe
    const events = await db.select().from(activityEvents).where(and(eq(activityEvents.entityId, e.id), eq(activityEvents.action, "expense.voided")));
    expect(events).toHaveLength(1);
    expect((await getProjectCostSummary(owner, acme, pBudget)).budget?.spent).toBe("0.00");
    expect((await listExpenses(owner, acme, { projectId: pBudget })).items).toHaveLength(0);
    expect((await listExpenses(owner, acme, { projectId: pBudget, includeVoided: true })).items).toHaveLength(1);
    await expect(updateExpense(owner, acme, e.id, exp())).rejects.toThrow("Voided");
    expect((await getExpense(owner, acme, e.id)).expense.voidReason).toBe("Entered twice"); // row kept
  });
  it("blocks changes on archived projects until restored", async () => {
    const p = (await createProject(owner, acme, { name: "To archive", status: "ACTIVE" })).id;
    const e = await createExpense(owner, acme, p, exp());
    await archiveProject(owner, acme, p);
    await expect(createExpense(owner, acme, p, exp())).rejects.toThrow("Restore");
    await expect(updateExpense(owner, acme, e.id, exp({ amount: "9" }))).rejects.toThrow("Restore");
    await expect(voidExpense(owner, acme, e.id, "reason")).rejects.toThrow("Restore");
    expect((await getExpense(owner, acme, e.id)).canModify).toBe(false); // still readable
    await restoreProject(owner, acme, p);
    await expect(updateExpense(owner, acme, e.id, exp({ amount: "9" }))).resolves.toBeTruthy();
  });
});

describe("budget summary", () => {
  it("compares spend with budget in the budget's currency only", async () => {
    await createExpense(owner, acme, pBudget, exp({ amount: "400.10" }));
    await createExpense(owner, acme, pBudget, exp({ amount: "700.00", currency: "MKD" }));
    let b = await getProjectCostSummary(owner, acme, pBudget);
    expect(b.budget).toEqual({ amount: "1000.00", currency: "EUR", spent: "400.10", remaining: "599.90" });
    expect(b.otherCurrencies).toBe(true);
    await createExpense(owner, acme, pBudget, exp({ amount: "700.00" }));
    b = await getProjectCostSummary(owner, acme, pBudget);
    expect(b.budget?.remaining).toBe("-100.10"); // over budget, exact
  });
});

describe("expense events never leak to people without expense access", () => {
  it("hides amounts from the member's dashboard and project activity", async () => {
    await expect(getDashboard(member, acme)).rejects.toBeInstanceOf(ForbiddenError); // workers no longer get the company dashboard at all
    const memberProject = await getProjectActivity(member, acme, pManaged);
    expect(memberProject.some((e) => e.action.startsWith("expense."))).toBe(false);
    const pmOther = await getProjectActivity(pm, acme, pOther);
    expect(pmOther.some((e) => e.action.startsWith("expense."))).toBe(false);
  });
  it("shows them to owners and to the managing PM", async () => {
    expect((await getDashboard(owner, acme)).recent.some((e) => e.action.startsWith("expense."))).toBe(true);
    expect((await getProjectActivity(pm, acme, pManaged)).some((e) => e.action.startsWith("expense."))).toBe(true);
  });
});
