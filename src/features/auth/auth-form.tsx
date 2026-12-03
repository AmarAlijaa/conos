"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormError, SubmitButton } from "@/components/form-bits";
import { signInAction, type FormState } from "./actions";

export function AuthForm({ redirectTo }: { redirectTo?: string }) {
  const [state, action] = useActionState<FormState, FormData>(signInAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="redirectTo" value={redirectTo ?? "/"} />
      <FormError message={state.error} />
      <Field label="Email" name="email" type="email" autoComplete="email" errors={state.fieldErrors?.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" errors={state.fieldErrors?.password} />
      <p className="text-right text-sm"><Link className="text-signal-dark underline" href="/forgot-password">Forgot password?</Link></p>
      <SubmitButton pendingText="Signing in…">Sign in</SubmitButton>
      <p className="text-center text-sm text-ink-soft">
        New to ConOS? <Link className="font-medium text-signal-dark underline" href="/sign-up">Create an account</Link>
      </p>
    </form>
  );
}
