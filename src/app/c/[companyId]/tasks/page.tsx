import Link from "next/link";
import { TaskList } from "@/components/task-list";
import { PRIORITY_LABEL, TASK_STATUS_LABEL, type PriorityKey, type TaskStatusKey } from "@/features/tasks/labels";
import { uuidSchema } from "@/lib/validation";
import { listMembers } from "@/server/services/members";
import { listProjectOptions } from "@/server/services/projects";
import { DUE_SOON_DAYS } from "@/server/services/dashboard";
import { listTasks } from "@/server/services/tasks";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Tasks" };
type SP = { status?: string; assignee?: string; project?: string; priority?: string; due?: string; page?: string };

export default async function TasksPage({ params, searchParams }: { params: Promise<{ companyId: string }>; searchParams: Promise<SP> }) {
  const { companyId } = await params;
  const sp = await searchParams;
  const userId = await requireUserId();
  const status = sp.status === "all" || (sp.status && sp.status in TASK_STATUS_LABEL) ? (sp.status as TaskStatusKey | "all") : "open";
  const assignee = sp.assignee === "me" ? userId : sp.assignee === "unassigned" ? "unassigned" : uuidSchema.safeParse(sp.assignee).success ? sp.assignee : undefined;
  const projectId = uuidSchema.safeParse(sp.project).success ? sp.project : undefined;
  const priority = sp.priority && sp.priority in PRIORITY_LABEL ? (sp.priority as PriorityKey) : undefined;
  const page = Number.parseInt(sp.page ?? "1", 10) || 1;
  const [{ items, total, pageSize }, members, projects] = await Promise.all([
    listTasks(userId, companyId, { status, assigneeId: assignee, projectId, priority, overdue: sp.due === "overdue", dueWithinDays: sp.due === "week" ? DUE_SOON_DAYS : undefined, page }),
    listMembers(userId, companyId),
    listProjectOptions(userId, companyId),
  ]);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]);
    if (p > 1) q.set("page", String(p));
    return `/c/${companyId}/tasks${q.size ? `?${q}` : ""}`;
  };
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Tasks</h1>
      <form className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Filter tasks">
        <div><label htmlFor="s-status" className="label">Status</label>
          <select id="s-status" name="status" defaultValue={status} className="input">
            <option value="open">Open (not done)</option><option value="all">All</option>
            {(Object.keys(TASK_STATUS_LABEL) as TaskStatusKey[]).map((s) => <option key={s} value={s}>{TASK_STATUS_LABEL[s]}</option>)}
          </select></div>
        <div><label htmlFor="s-assignee" className="label">Assignee</label>
          <select id="s-assignee" name="assignee" defaultValue={sp.assignee ?? ""} className="input">
            <option value="">Anyone</option><option value="me">Me</option><option value="unassigned">Unassigned</option>
            {members.filter((m) => m.status === "ACTIVE").map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
          </select></div>
        <div><label htmlFor="s-project" className="label">Project</label>
          <select id="s-project" name="project" defaultValue={projectId ?? ""} className="input">
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></div>
        <div><label htmlFor="s-priority" className="label">Priority</label>
          <select id="s-priority" name="priority" defaultValue={priority ?? ""} className="input">
            <option value="">Any</option>
            {(Object.keys(PRIORITY_LABEL) as PriorityKey[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select></div>
        <div><label htmlFor="s-due" className="label">Due date</label>
          <select id="s-due" name="due" defaultValue={sp.due === "overdue" || sp.due === "week" ? sp.due : ""} className="input">
            <option value="">Any</option><option value="overdue">Overdue</option><option value="week">Due in the next 7 days</option>
          </select></div>
        <div className="flex items-end gap-2"><button className="btn">Apply filters</button><Link href={`/c/${companyId}/tasks`} className="btn-quiet">Reset</Link></div>
      </form>
      {items.length === 0 ? (
        <div className="panel p-6">
          <h2 className="font-semibold">No tasks match</h2>
          <p className="mt-1 text-ink-soft">Change the filters, or create tasks from a project&apos;s Tasks tab.</p>
        </div>
      ) : <TaskList companyId={companyId} items={items} showProject />}
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-quiet" href={href(page - 1)}>Previous</Link> : <span />}
          <span className="text-ink-soft">Page {page} of {pages} · {total} tasks</span>
          {page < pages ? <Link className="btn-quiet" href={href(page + 1)}>Next</Link> : <span />}
        </div>
      )}
    </div>
  );
}
