"use client";

import { useActionState } from "react";
import { CurrencySelect } from "@/components/currency-select";
import { Field, FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { createCompanyAction } from "./actions";

export function CreateCompanyForm() {
  const [state, action] = useActionState<FormState, FormData>(createCompanyAction, {});
  return (
    <form action={action} className="space-y-4">
      <FormError message={state.error} />
      <Field label="Company name" name="name" autoComplete="organization" errors={state.fieldErrors?.name} />
      <div>
        <label htmlFor="f-defaultCurrency" className="label">Default currency</label>
        <CurrencySelect id="f-defaultCurrency" name="defaultCurrency" defaultValue="EUR" />
        <p className="mt-1 text-sm text-ink-faint">Each expense can still use its own currency later.</p>
      </div>
      <SubmitButton pendingText="Creating workspace…">Create workspace</SubmitButton>
    </form>
  );
}
