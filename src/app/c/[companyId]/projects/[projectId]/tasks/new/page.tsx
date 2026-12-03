import { notFound } from "next/navigation";
import { createTaskAction } from "@/features/tasks/actions";
import { TaskForm } from "@/features/tasks/task-form";
import { loadProjectOr404 } from "@/server/project-loader";
import { listMembers } from "@/server/services/members";

export const metadata = { title: "New task" };

export default async function NewTaskPage({ params }: { params: Promise<{ companyId: string; projectId: string }> }) {
  const { companyId, projectId } = await params;
  const { userId, canEdit } = await loadProjectOr404(companyId, projectId);
  if (!canEdit) notFound();
  const members = (await listMembers(userId, companyId)).filter((m) => m.status === "ACTIVE");
  return <TaskForm action={createTaskAction.bind(null, companyId, projectId)} members={members} cancelHref={`/c/${companyId}/projects/${projectId}/tasks`} submitLabel="Create task" />;
}
