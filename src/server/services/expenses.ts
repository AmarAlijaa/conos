import { and, count, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { expenses, projects, users } from "@/db/schema";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { canAccessExpenses } from "@/lib/permissions";
import { expenseSchema, uuidSchema, voidReasonSchema } from "@/lib/validation";
import { requireMembership } from "../tenant";
import { recordActivity } from "./activity";
import { loadProject } from "./projects";

export const EXPENSE_PAGE_SIZE = 25;
const ARCHIVED_MSG = "Restore the project before changing its expenses";
const TRACKED = ["amount", "currency", "category", "transactionDate", "vendor", "description", "referenceNumber"] as const;

/** Members have no expense access by default; PMs see only projects they manage; Owner/Admin see all. */
async function requireExpenseUser(actorId: string, companyId: string) {
  const membership = await requireMembership(actorId, companyId);
  if (membership.role === "WORKER") throw new ForbiddenError();
  return membership;
}
const scope = (role: Parameters<typeof canAccessExpenses>[0], actorId: string): SQL | undefined =>
  canAccessExpenses(role, actorId, { managerId: null }) ? undefined : eq(projects.managerId, actorId);

async function loadExpense(tx: Tx | typeof db, companyId: string, expenseId: string) {
  if (!uuidSchema.safeParse(expenseId).success) throw new NotFoundError();
  const [row] = await tx
    .select({ expense: expenses, project: projects })
    .from(expenses)
    .innerJoin(projects, and(eq(projects.id, expenses.projectId), eq(projects.companyId, expenses.companyId)))
    .where(and(eq(expenses.id, expenseId), eq(expenses.companyId, companyId)))
    .limit(1);
  if (!row) throw new NotFoundError();
  return row;
}

export async function createExpense(actorId: string, companyId: string, projectId: string, input: unknown) {
  const membership = await requireExpenseUser(actorId, companyId);
  const data = expenseSchema.parse(input);
  return db.transaction(async (tx) => {
    const project = await loadProject(tx, companyId, projectId);
    if (!canAccessExpenses(membership.role, actorId, project)) throw new ForbiddenError();
    if (project.status === "ARCHIVED") throw new ConflictError(ARCHIVED_MSG);
    const [expense] = await tx
      .insert(expenses)
      .values({
        companyId, projectId, createdBy: actorId, amount: data.amount, currency: data.currency, category: data.category,
        transactionDate: data.transactionDate, vendor: data.vendor ?? null, description: data.description ?? null, referenceNumber: data.referenceNumber ?? null,
      })
      .returning();
    if (!expense) throw new Error("Expense insert failed");
    await recordActivity(tx, { companyId, actorId, entityType: "expense", entityId: expense.id, action: "expense.created", metadata: { projectId, amount: expense.amount, currency: expense.currency, category: expense.category } });
    return expense;
  });
}

export async function listExpenses(
  actorId: string, companyId: string,
  f: { projectId?: string; category?: (typeof expenses.$inferSelect)["category"]; includeVoided?: boolean; page?: number } = {},
) {
  const membership = await requireExpenseUser(actorId, companyId);
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const where = and(
    eq(expenses.companyId, companyId),
    scope(membership.role, actorId),
    f.projectId ? eq(expenses.projectId, f.projectId) : undefined,
    f.category ? eq(expenses.category, f.category) : undefined,
    f.includeVoided ? undefined : isNull(expenses.voidedAt),
  );
  const base = db.select({ n: count() }).from(expenses).innerJoin(projects, and(eq(projects.id, expenses.projectId), eq(projects.companyId, expenses.companyId))).where(where);
  const [items, [total]] = await Promise.all([
    db
      .select({ expense: expenses, projectName: projects.name, creatorName: users.name })
      .from(expenses)
      .innerJoin(projects, and(eq(projects.id, expenses.projectId), eq(projects.companyId, expenses.companyId)))
      .leftJoin(users, eq(users.id, expenses.createdBy))
      .where(where)
      .orderBy(desc(expenses.transactionDate), desc(expenses.createdAt), desc(expenses.id))
      .limit(EXPENSE_PAGE_SIZE)
      .offset((page - 1) * EXPENSE_PAGE_SIZE),
    base,
  ]);
  return { items, total: total?.n ?? 0, page, pageSize: EXPENSE_PAGE_SIZE };
}

export async function getExpense(actorId: string, companyId: string, expenseId: string) {
  const membership = await requireExpenseUser(actorId, companyId);
  const { expense, project } = await loadExpense(db, companyId, expenseId);
  if (!canAccessExpenses(membership.role, actorId, project)) throw new NotFoundError(); // don't reveal existence
  const ids = [expense.createdBy, expense.voidedBy].filter((x): x is string => !!x);
  const people = ids.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)) : [];
  const name = (id: string | null) => people.find((p) => p.id === id)?.name ?? null;
  return { expense, project, creatorName: name(expense.createdBy), voidedByName: name(expense.voidedBy), canModify: project.status !== "ARCHIVED" && !expense.voidedAt };
}

export async function updateExpense(actorId: string, companyId: string, expenseId: string, input: unknown) {
  const membership = await requireExpenseUser(actorId, companyId);
  const data = expenseSchema.parse(input);
  return db.transaction(async (tx) => {
    const { expense, project } = await loadExpense(tx, companyId, expenseId);
    if (!canAccessExpenses(membership.role, actorId, project)) throw new NotFoundError();
    if (project.status === "ARCHIVED") throw new ConflictError(ARCHIVED_MSG);
    if (expense.voidedAt) throw new ConflictError("Voided expenses can't be edited");
    const next = {
      amount: data.amount, currency: data.currency, category: data.category, transactionDate: data.transactionDate,
      vendor: data.vendor ?? null, description: data.description ?? null, referenceNumber: data.referenceNumber ?? null,
    };
    // Compare amounts numerically so "10.5" vs "10.50" isn't reported as a change (comparison only; never stored).
    const same = (k: (typeof TRACKED)[number]) => (k === "amount" ? Number(expense.amount) === Number(next.amount) : (expense[k] ?? null) === (next[k] ?? null));
    const changed = TRACKED.filter((k) => !same(k));
    const [updated] = await tx.update(expenses).set(next).where(and(eq(expenses.id, expenseId), eq(expenses.companyId, companyId))).returning();
    if (!updated) throw new NotFoundError();
    if (changed.length) {
      const money = changed.includes("amount") || changed.includes("currency");
      await recordActivity(tx, {
        companyId, actorId, entityType: "expense", entityId: expenseId, action: "expense.updated",
        metadata: { projectId: expense.projectId, fields: changed, ...(money ? { from: { amount: expense.amount, currency: expense.currency }, to: { amount: updated.amount, currency: updated.currency } } : {}) },
      });
    }
    return updated;
  });
}

export async function voidExpense(actorId: string, companyId: string, expenseId: string, reason: unknown) {
  const membership = await requireExpenseUser(actorId, companyId);
  const why = voidReasonSchema.parse(reason);
  await db.transaction(async (tx) => {
    const { expense, project } = await loadExpense(tx, companyId, expenseId);
    if (!canAccessExpenses(membership.role, actorId, project)) throw new NotFoundError();
    if (project.status === "ARCHIVED") throw new ConflictError(ARCHIVED_MSG);
    if (expense.voidedAt) return; // idempotent: safe to retry
    await tx.update(expenses).set({ voidedAt: new Date(), voidedBy: actorId, voidReason: why }).where(and(eq(expenses.id, expenseId), eq(expenses.companyId, companyId), isNull(expenses.voidedAt)));
    await recordActivity(tx, { companyId, actorId, entityType: "expense", entityId: expenseId, action: "expense.voided", metadata: { projectId: expense.projectId, amount: expense.amount, currency: expense.currency, reason: why } });
  });
}

/** Totals stay in each expense's own currency (no silent conversion). Sums are computed by Postgres numeric. */
export async function getProjectCostSummary(actorId: string, companyId: string, projectId: string) {
  const membership = await requireExpenseUser(actorId, companyId);
  const project = await loadProject(db, companyId, projectId);
  if (!canAccessExpenses(membership.role, actorId, project)) throw new NotFoundError();
  const live = and(eq(expenses.companyId, companyId), eq(expenses.projectId, projectId), isNull(expenses.voidedAt));
  const [byCurrency, byCategory] = await Promise.all([
    db.select({ currency: expenses.currency, total: sql<string>`sum(${expenses.amount})::text`, count: sql<number>`count(*)::int` }).from(expenses).where(live).groupBy(expenses.currency).orderBy(expenses.currency),
    db.select({ currency: expenses.currency, category: expenses.category, total: sql<string>`sum(${expenses.amount})::text` }).from(expenses).where(live).groupBy(expenses.currency, expenses.category).orderBy(expenses.currency, sql`sum(${expenses.amount}) desc`),
  ]);
  let budget: { amount: string; currency: string; spent: string; remaining: string } | null = null;
  if (project.budget && project.currency) {
    const [r] = await db
      .select({ spent: sql<string>`coalesce(sum(${expenses.amount}), 0.00)::text`, remaining: sql<string>`(${project.budget}::numeric - coalesce(sum(${expenses.amount}), 0.00))::text` })
      .from(expenses)
      .where(and(live, eq(expenses.currency, project.currency)));
    budget = { amount: project.budget, currency: project.currency, spent: r?.spent ?? "0", remaining: r?.remaining ?? project.budget };
  }
  return { byCurrency, byCategory, budget, otherCurrencies: !!project.currency && byCurrency.some((c) => c.currency !== project.currency) };
}

/** Company-wide totals per currency, limited to what the actor may see. */
export async function getCompanyCostSummary(actorId: string, companyId: string) {
  const membership = await requireExpenseUser(actorId, companyId);
  return db
    .select({ currency: expenses.currency, total: sql<string>`sum(${expenses.amount})::text`, count: sql<number>`count(*)::int` })
    .from(expenses)
    .innerJoin(projects, and(eq(projects.id, expenses.projectId), eq(projects.companyId, expenses.companyId)))
    .where(and(eq(expenses.companyId, companyId), isNull(expenses.voidedAt), scope(membership.role, actorId)))
    .groupBy(expenses.currency)
    .orderBy(expenses.currency);
}
