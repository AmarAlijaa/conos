import { notFound } from "next/navigation";
import { createExpenseAction } from "@/features/expenses/actions";
import { ExpenseForm } from "@/features/expenses/expense-form";
import { todayIn } from "@/lib/dates";
import { loadProjectOr404 } from "@/server/project-loader";
import { getCompanyForMember } from "@/server/services/companies";

export const metadata = { title: "Add expense" };

export default async function NewExpensePage({ params }: { params: Promise<{ companyId: string; projectId: string }> }) {
  const { companyId, projectId } = await params;
  const { userId, project, canExpenses } = await loadProjectOr404(companyId, projectId);
  if (!canExpenses || project.status === "ARCHIVED") notFound();
  const { company } = await getCompanyForMember(userId, companyId);
  return (
    <ExpenseForm
      action={createExpenseAction.bind(null, companyId, projectId)}
      defaultCurrency={project.currency ?? company.defaultCurrency}
      today={todayIn(company.timezone)}
      cancelHref={`/c/${companyId}/projects/${projectId}/expenses`}
      submitLabel="Save expense"
    />
  );
}
