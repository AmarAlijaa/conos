import { notFound } from "next/navigation";
import { createProjectAction } from "@/features/projects/actions";
import { ProjectForm } from "@/features/projects/project-form";
import { can } from "@/lib/permissions";
import { getCompanyForMember } from "@/server/services/companies";
import { listMembers } from "@/server/services/members";
import { requireUserId } from "@/server/session";

export const metadata = { title: "New project" };

export default async function NewProjectPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const userId = await requireUserId();
  const { company, role } = await getCompanyForMember(userId, companyId);
  if (!can(role, "projects:create")) notFound();
  const members = (await listMembers(userId, companyId)).filter((m) => m.status === "ACTIVE");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">New project</h1>
      <ProjectForm action={createProjectAction.bind(null, companyId)} members={members} defaultCurrency={company.defaultCurrency}
        cancelHref={`/c/${companyId}/projects`} submitLabel="Create project" />
    </div>
  );
}
