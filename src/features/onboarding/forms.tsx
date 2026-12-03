"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { CurrencySelect } from "@/components/currency-select";
import { Field, FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { joinWithCodeAction, registerInvitedAction, registerJoinAction, registerOwnerAction, setJoinCodeAction } from "./actions";

const signInLink = (redirectTo?: string) => (
  <p className="text-center text-sm text-ink-soft">
    Already have an account? <Link className="font-medium text-signal-dark underline" href={redirectTo ? `/sign-in?redirectTo=${encodeURIComponent(redirectTo)}` : "/sign-in"}>Sign in</Link>
  </p>
);

export function OwnerSignUpForm() {
  const [s, action] = useActionState<FormState, FormData>(registerOwnerAction, {});
  const e = s.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <FormError message={s.error} />
      <Field label="Company name" name="companyName" autoComplete="organization" errors={e.companyName} />
      <div>
        <label htmlFor="f-defaultCurrency" className="label">Company currency</label>
        <CurrencySelect id="f-defaultCurrency" name="defaultCurrency" defaultValue="EUR" />
      </div>
      <Field label="Your name" name="name" autoComplete="name" errors={e.name} />
      <Field label="Email" name="email" type="email" autoComplete="email" errors={e.email} />
      <Field label="Password (10+ characters)" name="password" type="password" autoComplete="new-password" minLength={10} errors={e.password} />
      <SubmitButton pendingText="Creating workspace…">Create company workspace</SubmitButton>
      {signInLink()}
    </form>
  );
}

export function JoinSignUpForm() {
  const [s, action] = useActionState<FormState, FormData>(registerJoinAction, {});
  const e = s.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <FormError message={s.error} />
      <div>
        <label htmlFor="f-joinCode" className="label">Company code</label>
        <input id="f-joinCode" name="joinCode" required autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD-2345"
          className="input font-mono text-lg uppercase tracking-widest" aria-invalid={e.joinCode ? true : undefined} />
        <p className="mt-1 text-sm text-ink-faint">Ask your manager for it. They approve you after you sign up.</p>
        {e.joinCode?.map((m) => <p key={m} className="field-error">{m}</p>)}
      </div>
      <Field label="Your name" name="name" autoComplete="name" errors={e.name} />
      <Field label="Email" name="email" type="email" autoComplete="email" errors={e.email} />
      <Field label="Password (10+ characters)" name="password" type="password" autoComplete="new-password" minLength={10} errors={e.password} />
      <SubmitButton pendingText="Sending request…" variant="site">Request to join</SubmitButton>
      {signInLink()}
    </form>
  );
}

/** Invited worker: two fields. Email and role come from the invitation itself. */
export function InvitedSignUpForm({ token, email }: { token: string; email: string }) {
  const [s, action] = useActionState<FormState, FormData>(registerInvitedAction.bind(null, token), {});
  const e = s.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <FormError message={s.error} />
      <p className="text-sm text-ink-soft">Your account will use <span className="font-medium text-ink">{email}</span></p>
      <Field label="Your name" name="name" autoComplete="name" errors={e.name} />
      <Field label="Choose a password (10+ characters)" name="password" type="password" autoComplete="new-password" minLength={10} errors={e.password} />
      <SubmitButton pendingText="Joining…" variant="site">Join the team</SubmitButton>
      {signInLink(`/invite/${token}`)}
    </form>
  );
}

export function JoinWithCodeForm() {
  const [s, action] = useActionState<FormState, FormData>(joinWithCodeAction, {});
  return (
    <form action={action} className="space-y-4">
      <FormError message={s.error} />
      <div>
        <label htmlFor="f-code" className="label">Company code</label>
        <input id="f-code" name="joinCode" required autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD-2345"
          className="input font-mono text-lg uppercase tracking-widest" />
      </div>
      <SubmitButton pendingText="Sending request…" variant="site">Request to join</SubmitButton>
    </form>
  );
}

export function JoinCodePanel({ companyId, code }: { companyId: string; code: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const run = (mode: "generate" | "disable") => start(async () => { const r = await setJoinCodeAction(companyId, mode); setError(r.error); });
  return (
    <div className="space-y-3">
      {code ? (
        <>
          <p className="select-all rounded-md bg-slate-surface px-4 py-3 text-center font-mono text-3xl font-bold tracking-widest" aria-label="Company code">{`${code.slice(0, 4)}-${code.slice(4)}`}</p>
          <p className="text-sm text-ink-soft">Share this with your crew. Anyone who uses it still needs your approval.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-quiet" disabled={pending} onClick={() => window.confirm("Make a new code? The old one stops working.") && run("generate")}>New code</button>
            <button type="button" className="btn-quiet" disabled={pending} onClick={() => run("disable")}>Turn off</button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-ink-soft">Off. Turn it on to let employees ask to join without an individual invitation.</p>
          <button type="button" className="btn" disabled={pending} onClick={() => run("generate")}>{pending ? "Working…" : "Create company code"}</button>
        </>
      )}
      {error && <p role="alert" className="field-error">{error}</p>}
    </div>
  );
}
