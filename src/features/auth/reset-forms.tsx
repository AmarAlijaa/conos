"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Field, FormError, SubmitButton } from "@/components/form-bits";
import { forgotPasswordAction, resetPasswordAction, type FormState } from "./actions";

export function ForgotPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(forgotPasswordAction, {});
  if (state.link === "sent") {
    return (
      <div className="space-y-3" role="status">
        <p>If an account exists for that email, a reset link is on its way. It works for one hour.</p>
        <Link href="/sign-in" className="text-sm font-medium text-signal-dark underline">Back to sign in</Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <FormError message={state.error} />
      <Field label="Email" name="email" type="email" autoComplete="email" errors={state.fieldErrors?.email} />
      <SubmitButton pendingText="Sending…">Send reset link</SubmitButton>
      <p className="text-center text-sm"><Link href="/sign-in" className="text-signal-dark underline">Back to sign in</Link></p>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState<FormState, FormData>(resetPasswordAction.bind(null, token), {});
  return (
    <form action={action} className="space-y-4">
      <FormError message={state.error} />
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} errors={state.fieldErrors?.password} />
      <SubmitButton pendingText="Saving…">Set new password</SubmitButton>
    </form>
  );
}
