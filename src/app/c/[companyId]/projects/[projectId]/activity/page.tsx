import { describeActivity } from "@/features/projects/labels";
import { loadProjectOr404 } from "@/server/project-loader";
import { getProjectActivity } from "@/server/services/projects";

export const metadata = { title: "Project activity" };

export default async function ProjectActivity({ params }: { params: Promise<{ companyId: string; projectId: string }> }) {
  const { companyId, projectId } = await params;
  const { userId } = await loadProjectOr404(companyId, projectId);
  const events = await getProjectActivity(userId, companyId, projectId);
  return (
    <ul className="panel divide-y divide-slate-line">
      {events.map((e) => (
        <li key={e.id} className="px-4 py-3">
          <p><span className="font-medium">{e.actorName ?? "Someone"}</span> {describeActivity(e.action, e.metadata)}</p>
          <p className="text-sm text-ink-faint">{e.createdAt.toISOString().replace("T", " ").slice(0, 16)} UTC</p>
        </li>
      ))}
    </ul>
  );
}
