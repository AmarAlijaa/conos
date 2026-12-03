"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CurrencySelect } from "@/components/currency-select";
import { FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { STATUS_LABEL } from "./labels";

export type ProjectFormValues = {
  name?: string; code?: string | null; clientName?: string | null; location?: string | null; description?: string | null;
  status?: "PLANNED" | "ACTIVE" | "ON_HOLD" | "COMPLETED"; startDate?: string | null; targetEndDate?: string | null;
  managerId?: string | null; budget?: string | null; currency?: string | null; teamIds?: string[];
};

export function ProjectForm({
  action, initial = {}, members, defaultCurrency, cancelHref, submitLabel,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial?: ProjectFormValues;
  members: { userId: string; name: string }[];
  defaultCurrency: string;
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  const fe = state.fieldErrors ?? {};
  const err = (k: string) => fe[k]?.map((m) => <p key={m} className="field-error">{m}</p>);
  return (
    <form action={formAction} className="panel max-w-2xl space-y-5 p-5">
      <FormError message={state.error} />
      <div>
        <label htmlFor="f-name" className="label">Project name</label>
        <input id="f-name" name="name" required maxLength={160} defaultValue={initial.name ?? ""} className="input" />
        {err("name")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="f-code" className="label">Project code (optional)</label>
          <input id="f-code" name="code" maxLength={30} defaultValue={initial.code ?? ""} className="input" />
          {err("code")}
        </div>
        <div>
          <label htmlFor="f-status" className="label">Status</label>
          <select id="f-status" name="status" defaultValue={initial.status ?? "PLANNED"} className="input">
            {(["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED"] as const).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="f-clientName" className="label">Client</label>
          <input id="f-clientName" name="clientName" maxLength={160} defaultValue={initial.clientName ?? ""} className="input" />
        </div>
        <div>
          <label htmlFor="f-location" className="label">Site location</label>
          <input id="f-location" name="location" maxLength={300} defaultValue={initial.location ?? ""} className="input" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="f-startDate" className="label">Start date</label>
          <input id="f-startDate" name="startDate" type="date" defaultValue={initial.startDate ?? ""} className="input" />
          {err("startDate")}
        </div>
        <div>
          <label htmlFor="f-targetEndDate" className="label">Target end date</label>
          <input id="f-targetEndDate" name="targetEndDate" type="date" defaultValue={initial.targetEndDate ?? ""} className="input" />
          {err("targetEndDate")}
        </div>
      </div>
      <div>
        <label htmlFor="f-managerId" className="label">Project manager</label>
        <select id="f-managerId" name="managerId" defaultValue={initial.managerId ?? ""} className="input">
          <option value="">Not assigned</option>
          {members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
        </select>
        {err("managerId")}
      </div>
      <fieldset>
        <legend className="label">Team (optional)</legend>
        <p className="mb-2 text-sm text-ink-faint">People working on this project. Listing someone here doesn&apos;t change what they can see or edit.</p>
        {members.length === 0 ? <p className="text-sm text-ink-faint">No team members yet.</p> : (
          <div className="grid gap-1 sm:grid-cols-2">
            {members.map((m) => (
              <label key={m.userId} className="flex min-h-11 items-center gap-3 rounded-md border border-slate-line px-3">
                <input type="checkbox" name="teamIds" value={m.userId} defaultChecked={initial.teamIds?.includes(m.userId)} className="h-4 w-4" />
                <span className="truncate">{m.name}</span>
              </label>
            ))}
          </div>
        )}
        {err("teamIds")}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="f-budget" className="label">Budget (optional)</label>
          <input id="f-budget" name="budget" inputMode="decimal" placeholder="0.00" defaultValue={initial.budget ?? ""} className="input" />
          {err("budget")}
        </div>
        <div>
          <label htmlFor="f-currency" className="label">Budget currency</label>
          <CurrencySelect id="f-currency" name="currency" defaultValue={initial.currency ?? defaultCurrency} />
          {err("currency")}
        </div>
      </div>
      <div>
        <label htmlFor="f-description" className="label">Description</label>
        <textarea id="f-description" name="description" rows={4} maxLength={5000} defaultValue={initial.description ?? ""} className="input py-2" />
      </div>
      <div className="flex items-center gap-3">
        <div className="w-44"><SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton></div>
        <Link href={cancelHref} className="btn-quiet">Cancel</Link>
      </div>
    </form>
  );
}
