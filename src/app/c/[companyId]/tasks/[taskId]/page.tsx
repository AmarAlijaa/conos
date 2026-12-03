import { formatDate } from "@/lib/i18n";
import Link from "next/link";
import { PriorityLabel, TaskStatusBadge } from "@/components/task-badges";
import { CommentForm, DeleteTaskButton, StatusControl } from "@/features/tasks/task-controls";
import { loadTaskOr404 } from "@/server/task-loader";
import { listComments } from "@/server/services/tasks";

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="py-3 sm:grid sm:grid-cols-[10rem_1fr] sm:gap-4"><dt className="text-sm text-ink-soft">{label}</dt><dd className="mt-1 break-words sm:mt-0">{children}</dd></div>
);
const fmt = (d: Date) => `${d.toISOString().replace("T", " ").slice(0, 16)} UTC`;

export default async function TaskPage({ params }: { params: Promise<{ companyId: string; taskId: string }> }) {
  const { companyId, taskId } = await params;
  const { userId, task, project, assigneeName, creatorName, completedByName, overdue, canManage, canChangeStatus, canComment } = await loadTaskOr404(companyId, taskId);
  const comments = await listComments(userId, companyId, taskId);
  return (
    <div className="space-y-6">
      <Link href={`/c/${companyId}/projects/${project.id}/tasks`} className="text-sm text-ink-soft underline-offset-2 hover:underline">{project.name} tasks</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-semibold">{task.title}</h1>
          <div className="mt-2 flex items-center gap-3"><TaskStatusBadge status={task.status} /><PriorityLabel priority={task.priority} />{overdue && <span className="text-sm font-semibold text-danger">Overdue</span>}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && <Link href={`/c/${companyId}/tasks/${taskId}/edit`} className="btn">Edit task</Link>}
          {canManage && <DeleteTaskButton companyId={companyId} taskId={taskId} projectId={project.id} />}
        </div>
      </div>
      {project.archived && <p className="panel px-4 py-3 text-sm text-ink-soft">This project is archived. Restore it to change its tasks.</p>}
      {canChangeStatus && <StatusControl companyId={companyId} taskId={taskId} status={task.status} />}
      <dl className="panel divide-y divide-slate-line px-4">
        <Row label="Project"><Link className="underline" href={`/c/${companyId}/projects/${project.id}`}>{project.name}</Link></Row>
        <Row label="Assignee">{assigneeName ?? <span className="text-ink-faint">Unassigned</span>}</Row>
        <Row label="Start date">{(task.startDate && formatDate(task.startDate)) ?? <span className="text-ink-faint">Not set</span>}</Row>
        <Row label="Due date">{(task.dueDate && formatDate(task.dueDate)) ?? <span className="text-ink-faint">Not set</span>}</Row>
        <Row label="Created by">{creatorName ?? "Former member"} · {fmt(task.createdAt)}</Row>
        {task.completedAt && <Row label="Completed">{fmt(task.completedAt)}{completedByName ? ` by ${completedByName}` : ""}</Row>}
        <Row label="Description">{task.description ? <span className="whitespace-pre-wrap">{task.description}</span> : <span className="text-ink-faint">No description</span>}</Row>
      </dl>
      <section aria-labelledby="comments-h" className="space-y-4">
        <h2 id="comments-h" className="text-lg font-semibold">Comments</h2>
        {comments.length === 0 ? <p className="text-ink-soft">No comments yet.</p> : (
          <ul className="panel divide-y divide-slate-line">
            {comments.map((c) => (
              <li key={c.id} className="px-4 py-3"><p className="text-sm"><span className="font-medium">{c.authorName}</span> <span className="text-ink-faint">· {fmt(c.createdAt)}</span></p><p className="mt-1 whitespace-pre-wrap break-words">{c.body}</p></li>
            ))}
          </ul>
        )}
        {canComment && <div className="panel max-w-2xl p-4"><CommentForm companyId={companyId} taskId={taskId} /></div>}
      </section>
    </div>
  );
}
