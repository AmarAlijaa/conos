"use client";

import { useActionState } from "react";
import { FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { voidExpenseAction } from "./actions";

export function VoidExpenseForm({ companyId, expenseId }: { companyId: string; expenseId: string }) {
  const [state, action] = useActionState<FormState, FormData>(voidExpenseAction.bind(null, companyId, expenseId), {});
  return (
    <details className="panel p-4">
      <summary className="cursor-pointer text-sm font-medium text-danger">Void this expense</summary>
      <form action={action} className="mt-4 max-w-md space-y-3">
        <p className="text-sm text-ink-soft">Voided expenses stay on record but are excluded from totals. This can&apos;t be undone.</p>
        <FormError message={state.error} />
        <div>
          <label htmlFor="f-reason" className="label">Reason</label>
          <textarea id="f-reason" name="reason" rows={2} required minLength={3} maxLength={500} className="input py-2" />
          {state.fieldErrors?.reason?.map((m) => <p key={m} className="field-error">{m}</p>)}
        </div>
        <div className="w-40"><SubmitButton pendingText="Voiding…">Void expense</SubmitButton></div>
      </form>
    </details>
  );
}
