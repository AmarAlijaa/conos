import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { CreateCompanyForm } from "@/features/companies/create-company-form";
import { JoinWithCodeForm } from "@/features/onboarding/forms";
import { listUserCompanies } from "@/server/services/companies";
import { listMyJoinRequests } from "@/server/services/onboarding";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Get started" };

export default async function OnboardingPage() {
  const userId = await requireUserId();
  const [companies, requests] = await Promise.all([listUserCompanies(userId), listMyJoinRequests(userId)]);
  if (companies.length > 0) redirect("/");
  return (
    <AuthShell title="Welcome to ConOS">
      <div className="space-y-8">
        {requests.some((r) => r.status === "PENDING") && <p className="rounded-md bg-slate-surface px-3 py-2 text-sm">You have a request waiting for approval. <a className="font-medium text-signal-dark underline" href="/join/pending">See status</a></p>}
        <section>
          <h2 className="mb-3 font-semibold">I work for a company</h2>
          <JoinWithCodeForm />
        </section>
        <section className="border-t border-slate-line pt-6">
          <h2 className="mb-3 font-semibold">I run a company</h2>
          <CreateCompanyForm />
        </section>
      </div>
    </AuthShell>
  );
}
