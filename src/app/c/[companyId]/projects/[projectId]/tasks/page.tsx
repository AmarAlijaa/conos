import Link from "next/link";
import { TaskList } from "@/components/task-list";
import { loadProjectOr404 } from "@/server/project-loader";
import { listTasks } from "@/server/services/tasks";

export const metadata = { title: "Project tasks" };

export default async function ProjectTasks({ params, searchParams }: { params: Promise<{ companyId: string; projectId: string }>; searchParams: Promise<{ all?: string; page?: string }> }) {
  const { companyId, projectId } = await params;
  const sp = await searchParams;
  const { userId, canEdit } = await loadProjectOr404(companyId, projectId);
  const showAll = sp.all === "1";
  const page = Number.parseInt(sp.page ?? "1", 10) || 1;
  const { items, total, pageSize } = await listTasks(userId, companyId, { projectId, status: showAll ? "all" : "open", page });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const q = (p: number) => `?${new URLSearchParams({ ...(showAll ? { all: "1" } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={showAll ? "?" : "?all=1"} className="text-sm underline">{showAll ? "Show open tasks only" : "Include completed tasks"}</Link>
        {canEdit && <Link href={`/c/${companyId}/projects/${projectId}/tasks/new`} className="btn">New task</Link>}
      </div>
      {items.length === 0 ? (
        <div className="panel p-6"><h2 className="font-semibold">No tasks yet</h2><p className="mt-1 text-ink-soft">{canEdit ? "Add the first task and assign it to someone." : "Tasks added to this project will appear here."}</p></div>
      ) : <TaskList companyId={companyId} items={items} showProject={false} />}
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-quiet" href={q(page - 1)}>Previous</Link> : <span />}
          <span className="text-ink-soft">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn-quiet" href={q(page + 1)}>Next</Link> : <span />}
        </div>
      )}
    </div>
  );
}
