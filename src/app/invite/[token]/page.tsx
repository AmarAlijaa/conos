import Link from "next/link";
import { auth } from "@/auth";
import { AuthShell } from "@/components/auth-shell";
import { AcceptInvite } from "@/features/members/accept-invite";
import { InvitedSignUpForm } from "@/features/onboarding/forms";
import { ROLE_LABEL } from "@/lib/roles";
import { getInvitationPreview } from "@/server/services/onboarding";

export const metadata = { title: "Join your team" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [preview, session] = await Promise.all([getInvitationPreview(token), auth()]);
  if (!preview) {
    return (
      <AuthShell title="This invitation is no longer valid">
        <p className="text-ink-soft">It may have expired or already been used. Ask your manager to send a new one.</p>
        <Link href="/sign-in" className="btn mt-4 inline-flex">Sign in</Link>
      </AuthShell>
    );
  }
  const heading = `Join ${preview.companyName} as ${ROLE_LABEL[preview.role].toLowerCase()}`;
  return (
    <AuthShell title={heading}>
      {session?.user ? <AcceptInvite token={token} email={preview.email} /> : <InvitedSignUpForm token={token} email={preview.email} />}
    </AuthShell>
  );
}
