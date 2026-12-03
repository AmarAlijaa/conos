"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { PRIORITY_LABEL } from "./labels";

export type TaskFormValues = { title?: string; description?: string | null; priority?: keyof typeof PRIORITY_LABEL; assigneeId?: string | null; startDate?: string | null; dueDate?: string | null };

export function TaskForm({ action, initial = {}, members, cancelHref, submitLabel }: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial?: TaskFormValues;
  members: { userId: string; name: string }[];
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
        <label htmlFor="f-title" className="label">Task title</label>
        <input id="f-title" name="title" required maxLength={200} defaultValue={initial.title ?? ""} className="input" />
        {err("title")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="f-assigneeId" className="label">Assignee</label>
          <select id="f-assigneeId" name="assigneeId" defaultValue={initial.assigneeId ?? ""} className="input">
            <option value="">Unassigned</option>
            {members.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
          </select>
          {err("assigneeId")}
        </div>
        <div>
          <label htmlFor="f-priority" className="label">Priority</label>
          <select id="f-priority" name="priority" defaultValue={initial.priority ?? "NORMAL"} className="input">
            {(Object.keys(PRIORITY_LABEL) as (keyof typeof PRIORITY_LABEL)[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="f-startDate" className="label">Start date</label>
          <input id="f-startDate" name="startDate" type="date" defaultValue={initial.startDate ?? ""} className="input" />
          {err("startDate")}
        </div>
        <div>
          <label htmlFor="f-dueDate" className="label">Due date</label>
          <input id="f-dueDate" name="dueDate" type="date" defaultValue={initial.dueDate ?? ""} className="input" />
          {err("dueDate")}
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
