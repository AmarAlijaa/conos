import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { ProjectTabs } from "@/features/projects/project-tabs";
import { ArchiveButton } from "@/features/projects/archive-button";
import { loadProjectOr404 } from "@/server/project-loader";

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ companyId: string; projectId: string }> }) {
  const { companyId, projectId } = await params;
  const { project, canEdit, canArchive, canExpenses } = await loadProjectOr404(companyId, projectId);
  const base = `/c/${companyId}/projects/${projectId}`;
  return (
    <div className="space-y-6">
      <div>
        <Link href={`/c/${companyId}/projects`} className="text-sm text-ink-soft underline-offset-2 hover:underline">All projects</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-semibold">{project.name}</h1>
            <div className="mt-2 flex items-center gap-3"><StatusBadge status={project.status} />{project.code && <span className="text-sm text-ink-faint">{project.code}</span>}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {canEdit && <Link href={`${base}/edit`} className="btn">Edit project</Link>}
            {canArchive && <ArchiveButton companyId={companyId} projectId={projectId} archived={project.status === "ARCHIVED"} />}
          </div>
        </div>
      </div>
      <div className="border-b border-slate-line">
        <ProjectTabs base={base} tabs={[
          { href: "", label: "Overview" }, { href: "tasks", label: "Tasks" },
          ...(canExpenses ? [{ href: "expenses", label: "Expenses" }] : []),
          { href: "activity", label: "Activity" },
        ]} />
      </div>
      {children}
    </div>
  );
}
