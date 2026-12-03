"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { addCommentAction, deleteTaskAction, setTaskStatusAction } from "./actions";
import { TASK_STATUS_LABEL, type TaskStatusKey } from "./labels";

export function StatusControl({ companyId, taskId, status }: { companyId: string; taskId: string; status: TaskStatusKey }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <label htmlFor="task-status" className="label">Status</label>
      <select
        id="task-status" className="input max-w-xs" value={status} disabled={pending}
        onChange={(e) => { setError(undefined); const v = e.target.value; start(async () => { const r = await setTaskStatusAction(companyId, taskId, v); if (r.error) setError(r.error); }); }}
      >
        {(Object.keys(TASK_STATUS_LABEL) as TaskStatusKey[]).map((s) => <option key={s} value={s}>{TASK_STATUS_LABEL[s]}</option>)}
      </select>
      {pending && <p className="mt-1 text-sm text-ink-faint" role="status">Saving…</p>}
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
  );
}

export function DeleteTaskButton({ companyId, taskId, projectId }: { companyId: string; taskId: string; projectId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div>
      <button
        type="button" className="btn-quiet text-danger" disabled={pending}
        onClick={() => {
          if (!window.confirm("Delete this task and its comments? This can't be undone.")) return;
          start(async () => { const r = await deleteTaskAction(companyId, taskId, projectId); if (r?.error) setError(r.error); });
        }}
      >
        {pending ? "Deleting…" : "Delete task"}
      </button>
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
  );
}

export function CommentForm({ companyId, taskId }: { companyId: string; taskId: string }) {
  const [state, action] = useActionState<FormState, FormData>(addCommentAction.bind(null, companyId, taskId), {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.link === "posted") ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="space-y-3">
      <FormError message={state.error} />
      <div>
        <label htmlFor="f-body" className="label">Add a comment</label>
        <textarea id="f-body" name="body" rows={3} required maxLength={2000} className="input py-2" />
        {state.fieldErrors?.body?.map((m) => <p key={m} className="field-error">{m}</p>)}
      </div>
      <div className="w-40"><SubmitButton pendingText="Posting…">Post comment</SubmitButton></div>
    </form>
  );
}
