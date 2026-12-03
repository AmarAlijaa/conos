import { AuthShell } from "@/components/auth-shell";
import { OwnerSignUpForm } from "@/features/onboarding/forms";

export const metadata = { title: "Create your company workspace" };

export default function CompanySignUpPage() {
  return <AuthShell title="Create your company workspace"><OwnerSignUpForm /></AuthShell>;
}
