import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpenseList } from "@/components/expense-list";
import { EXPENSE_CATEGORY_LABEL, type ExpenseCategoryKey } from "@/features/expenses/labels";
import { ForbiddenError } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { uuidSchema } from "@/lib/validation";
import { getCompanyCostSummary, listExpenses } from "@/server/services/expenses";
import { listProjectOptions } from "@/server/services/projects";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Expenses" };
type SP = { project?: string; category?: string; voided?: string; page?: string };

export default async function ExpensesPage({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Promise<SP> }) {
  const { companyId } = await params;
  const sp = await searchParams;
  const userId = await requireUserId();
  const projectId = uuidSchema.safeParse(sp.project).success ? sp.project : undefined;
  const category = sp.category && sp.category in EXPENSE_CATEGORY_LABEL ? (sp.category as ExpenseCategoryKey) : undefined;
  const page = Number.parseInt(sp.page ?? "1", 10) || 1;
  let data;
  try {
    data = await Promise.all([
      listExpenses(userId, companyId, { projectId, category, includeVoided: sp.voided === "1", page }),
      getCompanyCostSummary(userId, companyId),
      listProjectOptions(userId, companyId),
    ]);
  } catch (e) {
    if (e instanceof ForbiddenError) notFound(); // members have no expense access
    throw e;
  }
  const [{ items, total, pageSize }, totals, projects] = data;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]);
    if (p > 1) q.set("page", String(p));
    return `/c/${companyId}/expenses${q.size ? `?${q}` : ""}`;
  };
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Expenses</h1>
      <section aria-label="Total spent" className="panel p-4">
        <h2 className="text-sm font-medium text-ink-soft">Total spent (all active records you can see)</h2>
        {totals.length === 0 ? <p className="mt-1 text-ink-faint">Nothing recorded yet</p> : (
          <ul className="mt-1 space-y-1">{totals.map((c) => <li key={c.currency} className="text-lg font-semibold">{formatMoney(c.total, c.currency)} <span className="text-sm font-normal text-ink-faint">· {c.count}</span></li>)}</ul>
        )}
        <p className="mt-2 text-sm text-ink-faint">Totals are kept per currency; nothing is converted. Add expenses from a project&apos;s Expenses tab.</p>
      </section>
      <form className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filter expenses">
        <div><label htmlFor="s-project" className="label">Project</label>
          <select id="s-project" name="project" defaultValue={projectId ?? ""} className="input"><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div><label htmlFor="s-category" className="label">Category</label>
          <select id="s-category" name="category" defaultValue={category ?? ""} className="input"><option value="">Any</option>{(Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategoryKey[]).map((c) => <option key={c} value={c}>{EXPENSE_CATEGORY_LABEL[c]}</option>)}</select></div>
        <div><label htmlFor="s-voided" className="label">Voided</label>
          <select id="s-voided" name="voided" defaultValue={sp.voided === "1" ? "1" : ""} className="input"><option value="">Hide</option><option value="1">Include</option></select></div>
        <div className="flex items-end gap-2"><button className="btn">Apply filters</button><Link href={`/c/${companyId}/expenses`} className="btn-quiet">Reset</Link></div>
      </form>
      {items.length === 0 ? (
        <div className="panel p-6"><h2 className="font-semibold">No expenses match</h2><p className="mt-1 text-ink-soft">Change the filters, or add an expense from a project&apos;s Expenses tab.</p></div>
      ) : <ExpenseList companyId={companyId} items={items} showProject />}
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-quiet" href={href(page - 1)}>Previous</Link> : <span />}
          <span className="text-ink-soft">Page {page} of {pages} · {total} expenses</span>
          {page < pages ? <Link className="btn-quiet" href={href(page + 1)}>Next</Link> : <span />}
        </div>
      )}
    </div>
  );
}
