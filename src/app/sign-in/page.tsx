import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/features/auth/auth-form";
import { safeRedirect } from "@/lib/validation";

export const metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ redirectTo?: string; callbackUrl?: string; reset?: string }> }) {
  const sp = await searchParams;
  return (
    <AuthShell title="Sign in to your workspace">
      {sp.reset === "1" && <p role="status" className="mb-4 rounded-md border border-signal/30 bg-signal/10 px-3 py-2 text-sm">Password updated. Sign in with your new password.</p>}
      <AuthForm redirectTo={safeRedirect(sp.redirectTo ?? sp.callbackUrl)} />
    </AuthShell>
  );
}
