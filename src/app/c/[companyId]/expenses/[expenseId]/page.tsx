import { formatDate } from "@/lib/i18n";
import Link from "next/link";
import { notFound } from "next/navigation";
import { VoidExpenseForm } from "@/features/expenses/void-form";
import { EXPENSE_CATEGORY_LABEL } from "@/features/expenses/labels";
import { formatDateTimeIn } from "@/lib/dates";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { getCompanyForMember } from "@/server/services/companies";
import { getExpense } from "@/server/services/expenses";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Expense" };
const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="py-3 sm:grid sm:grid-cols-[12rem_1fr] sm:gap-4">
    <dt className="text-sm text-ink-soft">{label}</dt>
    <dd className="mt-1 break-words sm:mt-0">{value || <span className="text-ink-faint">Not set</span>}</dd>
  </div>
);

export default async function ExpensePage({ params }: { params: Promise<{ companyId: string; expenseId: string }> }) {
  const { companyId, expenseId } = await params;
  const userId = await requireUserId();
  let d;
  try {
    d = await getExpense(userId, companyId, expenseId);
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) notFound();
    if (e instanceof AppError) throw e;
    throw e;
  }
  const { company } = await getCompanyForMember(userId, companyId);
  const { expense: e, project, creatorName, voidedByName, canModify } = d;
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/c/${companyId}/projects/${project.id}/expenses`} className="text-sm text-ink-soft underline-offset-2 hover:underline">{project.name} · Expenses</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <h1 className={`text-2xl font-semibold ${e.voidedAt ? "text-ink-faint line-through" : ""}`}>{formatMoney(e.amount, e.currency)}</h1>
          {canModify && <Link href={`/c/${companyId}/expenses/${e.id}/edit`} className="btn">Edit expense</Link>}
        </div>
        {e.voidedAt && <p className="mt-2 rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">Voided {formatDateTimeIn(e.voidedAt, company.timezone)}{voidedByName ? ` by ${voidedByName}` : ""}: {e.voidReason}</p>}
      </div>
      <dl className="panel divide-y divide-slate-line px-4">
        <Row label="Category" value={EXPENSE_CATEGORY_LABEL[e.category]} />
        <Row label="Date" value={formatDate(e.transactionDate)} />
        <Row label="Vendor / payee" value={e.vendor} />
        <Row label="Reference" value={e.referenceNumber} />
        <Row label="Note" value={e.description && <span className="whitespace-pre-wrap">{e.description}</span>} />
        <Row label="Recorded by" value={creatorName ? `${creatorName}, ${formatDateTimeIn(e.createdAt, company.timezone)}` : null} />
      </dl>
      {canModify && <VoidExpenseForm companyId={companyId} expenseId={e.id} />}
    </div>
  );
}
