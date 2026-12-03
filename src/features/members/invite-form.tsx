"use client";

import { useActionState } from "react";
import { Field, FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { inviteMemberAction } from "./actions";

export function InviteForm({ companyId }: { companyId: string }) {
  const [state, action] = useActionState<FormState, FormData>(inviteMemberAction.bind(null, companyId), {});
  return (
    <form action={action} className="space-y-4">
      <FormError message={state.error} />
      <Field label="Email" name="email" type="email" autoComplete="off" errors={state.fieldErrors?.email} />
      <div>
        <label htmlFor="f-role" className="label">Role</label>
        <select id="f-role" name="role" defaultValue="WORKER" className="input">
          <option value="WORKER">Field worker</option><option value="SUPERVISOR">Site supervisor</option><option value="MANAGER">Manager</option>
        </select>
      </div>
      <SubmitButton pendingText="Creating link…">Create invite link</SubmitButton>
      {state.link && (
        <div role="status" className="rounded-md border border-signal/40 bg-signal/5 p-3 text-sm">
          <p className="font-medium">Send this link to the invitee. It works once, for that email, for 7 days.</p>
          <input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} className="input mt-2 text-sm" aria-label="Invite link" />
          <p className="mt-2 text-ink-faint">It will not be shown again.</p>
        </div>
      )}
    </form>
  );
}
