import { notFound } from "next/navigation";
import { updateTaskAction } from "@/features/tasks/actions";
import { TaskForm } from "@/features/tasks/task-form";
import { loadTaskOr404 } from "@/server/task-loader";
import { listMembers } from "@/server/services/members";

export const metadata = { title: "Edit task" };

export default async function EditTaskPage({ params }: { params: Promise<{ companyId: string; taskId: string }> }) {
  const { companyId, taskId } = await params;
  const { userId, task, canManage } = await loadTaskOr404(companyId, taskId);
  if (!canManage) notFound();
  const members = (await listMembers(userId, companyId)).filter((m) => m.status === "ACTIVE");
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Edit task</h1>
      <TaskForm action={updateTaskAction.bind(null, companyId, taskId)} initial={task} members={members} cancelHref={`/c/${companyId}/tasks/${taskId}`} submitLabel="Save changes" />
    </div>
  );
}
