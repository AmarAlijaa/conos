"use client";

import { useActionState } from "react";
import { FormError, SubmitButton } from "@/components/form-bits";
import type { FormState } from "@/features/auth/actions";
import { acceptInvitationAction } from "./actions";

export function AcceptInvite({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState<FormState, FormData>(() => acceptInvitationAction(token), {});
  return (
    <form action={action} className="space-y-4">
      <p className="text-ink-soft">This invitation was sent to <span className="font-medium text-ink">{email}</span>. You need to be signed in with that email.</p>
      <FormError message={state.error} />
      <SubmitButton pendingText="Joining…" variant="site">Join workspace</SubmitButton>
    </form>
  );
}
