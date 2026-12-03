import { formatDate } from "@/lib/i18n";
import Link from "next/link";
import { PriorityLabel, TaskStatusBadge } from "@/components/task-badges";
import type { listTasks } from "@/server/services/tasks";

type Items = Awaited<ReturnType<typeof listTasks>>["items"];

export function TaskList({ companyId, items, showProject }: { companyId: string; items: Items; showProject: boolean }) {
  return (
    <ul className="panel divide-y divide-slate-line">
      {items.map(({ task, projectName, assigneeName, overdue }) => (
        <li key={task.id}>
          <Link href={`/c/${companyId}/tasks/${task.id}`} className="grid gap-1 px-4 py-3 hover:bg-slate-surface sm:grid-cols-[1fr_auto] sm:items-center">
            <div className="min-w-0">
              <p className="truncate font-medium">{task.title}</p>
              <p className="truncate text-sm text-ink-soft">
                {showProject && <>{projectName} · </>}{assigneeName ?? "Unassigned"}
              </p>
              <p className="text-sm">
                {task.dueDate ? (
                  <span className={overdue ? "font-semibold text-danger" : "text-ink-faint"}>{overdue ? "Overdue · " : "Due "}{formatDate(task.dueDate)}</span>
                ) : <span className="text-ink-faint">No due date</span>}
                <span className="mx-2 text-ink-faint">·</span><PriorityLabel priority={task.priority} />
              </p>
            </div>
            <TaskStatusBadge status={task.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
