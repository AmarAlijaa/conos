import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "@/features/auth/reset-forms";

export const metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return <AuthShell title="Reset your password"><ForgotPasswordForm /></AuthShell>;
}
