import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpenseList } from "@/components/expense-list";
import { EXPENSE_CATEGORY_LABEL } from "@/features/expenses/labels";
import { formatMoney } from "@/lib/money";
import { loadProjectOr404 } from "@/server/project-loader";
import { getProjectCostSummary, listExpenses } from "@/server/services/expenses";

export const metadata = { title: "Project expenses" };

export default async function ProjectExpenses({ params, searchParams }: { params: Promise<{ companyId: string; projectId: string }>; searchParams: Promise<{ voided?: string; page?: string }> }) {
  const { companyId, projectId } = await params;
  const sp = await searchParams;
  const { userId, project, canExpenses } = await loadProjectOr404(companyId, projectId);
  if (!canExpenses) notFound();
  const includeVoided = sp.voided === "1";
  const page = Number.parseInt(sp.page ?? "1", 10) || 1;
  const [summary, { items, total, pageSize }] = await Promise.all([
    getProjectCostSummary(userId, companyId, projectId),
    listExpenses(userId, companyId, { projectId, includeVoided, page }),
  ]);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const q = (p: number) => `?${new URLSearchParams({ ...(includeVoided ? { voided: "1" } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;
  const base = `/c/${companyId}/projects/${projectId}`;
  return (
    <div className="space-y-6">
      <section aria-label="Cost summary" className="grid gap-3 sm:grid-cols-2">
        {summary.budget && (
          <div className="panel p-4 sm:col-span-2">
            <p className="text-sm text-ink-soft">Budget ({summary.budget.currency})</p>
            <p className="mt-1 text-lg font-semibold">{formatMoney(summary.budget.spent, summary.budget.currency)} <span className="text-sm font-normal text-ink-soft">of {formatMoney(summary.budget.amount, summary.budget.currency)}</span></p>
            <p className={`text-sm ${summary.budget.remaining.startsWith("-") ? "font-semibold text-danger" : "text-ink-soft"}`}>
              {summary.budget.remaining.startsWith("-") ? `Over budget by ${formatMoney(summary.budget.remaining.slice(1), summary.budget.currency)}` : `${formatMoney(summary.budget.remaining, summary.budget.currency)} remaining`}
            </p>
            {summary.otherCurrencies && <p className="mt-1 text-sm text-ink-faint">Expenses in other currencies are not included in this comparison (no automatic conversion).</p>}
          </div>
        )}
        <div className="panel p-4">
          <h2 className="text-sm font-medium text-ink-soft">Total spent</h2>
          {summary.byCurrency.length === 0 ? <p className="mt-1 text-ink-faint">Nothing recorded yet</p> : (
            <ul className="mt-1 space-y-1">{summary.byCurrency.map((c) => <li key={c.currency} className="text-lg font-semibold">{formatMoney(c.total, c.currency)} <span className="text-sm font-normal text-ink-faint">· {c.count} {c.count === 1 ? "expense" : "expenses"}</span></li>)}</ul>
          )}
        </div>
        <div className="panel p-4">
          <h2 className="text-sm font-medium text-ink-soft">By category</h2>
          {summary.byCategory.length === 0 ? <p className="mt-1 text-ink-faint">—</p> : (
            <ul className="mt-1 space-y-1 text-sm">{summary.byCategory.map((c) => <li key={`${c.currency}${c.category}`} className="flex justify-between gap-3"><span>{EXPENSE_CATEGORY_LABEL[c.category]}</span><span>{formatMoney(c.total, c.currency)}</span></li>)}</ul>
          )}
        </div>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={includeVoided ? "?" : "?voided=1"} className="text-sm underline">{includeVoided ? "Hide voided expenses" : "Show voided expenses"}</Link>
        {project.status !== "ARCHIVED" && <Link href={`${base}/expenses/new`} className="btn">Add expense</Link>}
      </div>
      {items.length === 0 ? (
        <div className="panel p-6"><h2 className="font-semibold">No expenses yet</h2><p className="mt-1 text-ink-soft">Record what is spent on this project to see its costs here.</p></div>
      ) : <ExpenseList companyId={companyId} items={items} showProject={false} />}
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-quiet" href={q(page - 1)}>Previous</Link> : <span />}
          <span className="text-ink-soft">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn-quiet" href={q(page + 1)}>Next</Link> : <span />}
        </div>
      )}
    </div>
  );
}
