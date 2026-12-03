import { notFound } from "next/navigation";
import { updateExpenseAction } from "@/features/expenses/actions";
import { ExpenseForm } from "@/features/expenses/expense-form";
import { todayIn } from "@/lib/dates";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { getCompanyForMember } from "@/server/services/companies";
import { getExpense } from "@/server/services/expenses";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Edit expense" };

export default async function EditExpensePage({ params }: { params: Promise<{ companyId: string; expenseId: string }> }) {
  const { companyId, expenseId } = await params;
  const userId = await requireUserId();
  let d;
  try {
    d = await getExpense(userId, companyId, expenseId);
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ForbiddenError) notFound();
    throw e;
  }
  if (!d.canModify) notFound();
  const { company } = await getCompanyForMember(userId, companyId);
  return (
    <ExpenseForm
      action={updateExpenseAction.bind(null, companyId, expenseId)}
      initial={d.expense}
      defaultCurrency={company.defaultCurrency}
      today={todayIn(company.timezone)}
      cancelHref={`/c/${companyId}/expenses/${expenseId}`}
      submitLabel="Save changes"
    />
  );
}
