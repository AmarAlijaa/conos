import { AuthShell } from "@/components/auth-shell";
import { JoinSignUpForm } from "@/features/onboarding/forms";

export const metadata = { title: "Join your company" };

export default function JoinSignUpPage() {
  return <AuthShell title="Join your company"><JoinSignUpForm /></AuthShell>;
}
