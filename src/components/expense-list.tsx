import { formatDate } from "@/lib/i18n";
import Link from "next/link";
import { EXPENSE_CATEGORY_LABEL } from "@/features/expenses/labels";
import { formatMoney } from "@/lib/money";
import type { listExpenses } from "@/server/services/expenses";

type Items = Awaited<ReturnType<typeof listExpenses>>["items"];

export function ExpenseList({ companyId, items, showProject }: { companyId: string; items: Items; showProject: boolean }) {
  return (
    <ul className="panel divide-y divide-slate-line">
      {items.map(({ expense: e, projectName }) => (
        <li key={e.id}>
          <Link href={`/c/${companyId}/expenses/${e.id}`} className="grid gap-1 px-4 py-3 hover:bg-slate-surface sm:grid-cols-[1fr_auto] sm:items-center">
            <div className="min-w-0">
              <p className="truncate font-medium">{e.vendor ?? EXPENSE_CATEGORY_LABEL[e.category]}</p>
              <p className="truncate text-sm text-ink-soft">{showProject && <>{projectName} · </>}{EXPENSE_CATEGORY_LABEL[e.category]}</p>
              <p className="text-sm text-ink-faint">{formatDate(e.transactionDate)}{e.referenceNumber ? ` · ${e.referenceNumber}` : ""}</p>
            </div>
            <div className="sm:text-right">
              <p className={`font-semibold ${e.voidedAt ? "text-ink-faint line-through" : ""}`}>{formatMoney(e.amount, e.currency)}</p>
              {e.voidedAt && <p className="text-sm text-danger">Voided</p>}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
