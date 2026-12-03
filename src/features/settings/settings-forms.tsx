"use client";

import { useActionState } from "react";
import { CurrencySelect } from "@/components/currency-select";
import { FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { changePasswordAction, updateCompanyAction, updateProfileAction } from "./actions";

const Saved = ({ state }: { state: FormState }) => (state.link === "saved" ? <p role="status" className="text-sm text-signal-dark">Saved.</p> : null);
const Err = ({ state, k }: { state: FormState; k: string }) => <>{state.fieldErrors?.[k]?.map((m) => <p key={m} className="field-error">{m}</p>)}</>;

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [state, action] = useActionState<FormState, FormData>(updateProfileAction, {});
  return (
    <form action={action} className="space-y-4">
      <FormError message={state.error} />
      <div><label htmlFor="p-name" className="label">Your name</label><input id="p-name" name="name" required maxLength={100} defaultValue={name} className="input" /><Err state={state} k="name" /></div>
      <div><p className="label">Email</p><p className="text-ink-soft">{email}</p></div>
      <div className="flex items-center gap-3"><div className="w-40"><SubmitButton pendingText="Saving…">Save</SubmitButton></div><Saved state={state} /></div>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(changePasswordAction, {});
  return (
    <form action={action} className="space-y-4" key={state.link === "saved" ? "done" : "form"}>
      <FormError message={state.error} />
      <div><label htmlFor="pw-current" className="label">Current password</label><input id="pw-current" name="currentPassword" type="password" autoComplete="current-password" required className="input" /><Err state={state} k="currentPassword" /></div>
      <div><label htmlFor="pw-new" className="label">New password</label><input id="pw-new" name="newPassword" type="password" autoComplete="new-password" minLength={10} required className="input" /><Err state={state} k="newPassword" /></div>
      <div className="flex items-center gap-3"><div className="w-44"><SubmitButton pendingText="Saving…">Change password</SubmitButton></div><Saved state={state} /></div>
    </form>
  );
}

export function CompanyForm({ companyId, initial }: { companyId: string; initial: { name: string; timezone: string; defaultCurrency: string } }) {
  const [state, action] = useActionState<FormState, FormData>(updateCompanyAction.bind(null, companyId), {});
  return (
    <form action={action} className="space-y-4">
      <FormError message={state.error} />
      <div><label htmlFor="c-name" className="label">Company name</label><input id="c-name" name="name" required maxLength={120} defaultValue={initial.name} className="input" /><Err state={state} k="name" /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="c-tz" className="label">Time zone (IANA)</label><input id="c-tz" name="timezone" required defaultValue={initial.timezone} className="input" /><Err state={state} k="timezone" /></div>
        <div><label htmlFor="c-cur" className="label">Default currency</label><CurrencySelect id="c-cur" name="defaultCurrency" defaultValue={initial.defaultCurrency} /><Err state={state} k="defaultCurrency" /></div>
      </div>
      <p className="text-sm text-ink-faint">The default currency applies to new records only; existing amounts keep the currency they were saved with.</p>
      <div className="flex items-center gap-3"><div className="w-40"><SubmitButton pendingText="Saving…">Save</SubmitButton></div><Saved state={state} /></div>
    </form>
  );
}
