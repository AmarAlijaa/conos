import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ResetPasswordForm } from "@/features/auth/reset-forms";
import { isResetTokenValid } from "@/server/services/users";

export const metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = await isResetTokenValid(token);
  return (
    <AuthShell title="Choose a new password">
      {valid ? <ResetPasswordForm token={token} /> : (
        <div className="space-y-3">
          <p role="alert">This reset link is invalid or has expired.</p>
          <Link href="/forgot-password" className="text-sm font-medium text-signal-dark underline">Request a new link</Link>
        </div>
      )}
    </AuthShell>
  );
}
