import { notFound } from "next/navigation";
import { updateProjectAction } from "@/features/projects/actions";
import { ProjectForm } from "@/features/projects/project-form";
import { loadProjectOr404 } from "@/server/project-loader";
import { getCompanyForMember } from "@/server/services/companies";
import { listMembers } from "@/server/services/members";
import { getProjectTeam } from "@/server/services/projects";

export const metadata = { title: "Edit project" };

export default async function EditProjectPage({ params }: { params: Promise<{ companyId: string; projectId: string }> }) {
  const { companyId, projectId } = await params;
  const { project, canEdit, userId } = await loadProjectOr404(companyId, projectId);
  if (!canEdit) notFound();
  const { company } = await getCompanyForMember(userId, companyId);
  const [allMembers, team] = await Promise.all([listMembers(userId, companyId), getProjectTeam(userId, companyId, projectId)]);
  const members = allMembers.filter((m) => m.status === "ACTIVE");
  return (
    <ProjectForm
      action={updateProjectAction.bind(null, companyId, projectId)}
      initial={{ ...project, status: project.status === "ARCHIVED" ? "PLANNED" : project.status, teamIds: team.map((t) => t.userId) }}
      members={members} defaultCurrency={company.defaultCurrency}
      cancelHref={`/c/${companyId}/projects/${projectId}`} submitLabel="Save changes"
    />
  );
}
