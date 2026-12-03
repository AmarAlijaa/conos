"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CurrencySelect } from "@/components/currency-select";
import { FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { EXPENSE_CATEGORY_LABEL, type ExpenseCategoryKey } from "./labels";

export type ExpenseFormValues = {
  amount?: string; currency?: string; category?: ExpenseCategoryKey; transactionDate?: string;
  vendor?: string | null; description?: string | null; referenceNumber?: string | null;
};

export function ExpenseForm({ action, initial = {}, defaultCurrency, today, cancelHref, submitLabel }: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial?: ExpenseFormValues; defaultCurrency: string; today: string; cancelHref: string; submitLabel: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  const err = (k: string) => state.fieldErrors?.[k]?.map((m) => <p key={m} className="field-error">{m}</p>);
  return (
    <form action={formAction} className="panel max-w-2xl space-y-5 p-5">
      <FormError message={state.error} />
      <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
        <div>
          <label htmlFor="f-amount" className="label">Amount</label>
          <input id="f-amount" name="amount" inputMode="decimal" required defaultValue={initial.amount ?? ""} placeholder="0.00" className="input" />
          {err("amount")}
        </div>
        <div>
          <label htmlFor="f-currency" className="label">Currency</label>
          <CurrencySelect id="f-currency" name="currency" defaultValue={initial.currency ?? defaultCurrency} />
          {err("currency")}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="f-category" className="label">Category</label>
          <select id="f-category" name="category" required defaultValue={initial.category ?? ""} className="input">
            <option value="" disabled>Choose…</option>
            {(Object.keys(EXPENSE_CATEGORY_LABEL) as ExpenseCategoryKey[]).map((c) => <option key={c} value={c}>{EXPENSE_CATEGORY_LABEL[c]}</option>)}
          </select>
          {err("category")}
        </div>
        <div>
          <label htmlFor="f-transactionDate" className="label">Date</label>
          <input id="f-transactionDate" name="transactionDate" type="date" required defaultValue={initial.transactionDate ?? today} className="input" />
          {err("transactionDate")}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="f-vendor" className="label">Vendor / payee</label>
          <input id="f-vendor" name="vendor" maxLength={160} defaultValue={initial.vendor ?? ""} className="input" />
          {err("vendor")}
        </div>
        <div>
          <label htmlFor="f-referenceNumber" className="label">Reference / invoice no.</label>
          <input id="f-referenceNumber" name="referenceNumber" maxLength={80} defaultValue={initial.referenceNumber ?? ""} className="input" />
        </div>
      </div>
      <div>
        <label htmlFor="f-description" className="label">Note</label>
        <textarea id="f-description" name="description" rows={3} maxLength={2000} defaultValue={initial.description ?? ""} className="input py-2" />
      </div>
      <div className="flex items-center gap-3">
        <div className="w-44"><SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton></div>
        <Link href={cancelHref} className="btn-quiet">Cancel</Link>
      </div>
    </form>
  );
}
