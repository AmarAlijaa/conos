import { TaskList } from "@/components/task-list";
import { listTasks } from "@/server/services/tasks";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Today" };

export default async function TodayPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const userId = await requireUserId();
  const { items, today } = await listTasks(userId, companyId, { assigneeId: userId, status: "open" });
  const groups = [
    { title: "Overdue", tone: "text-danger", rows: items.filter((i) => i.overdue) },
    { title: "Today", tone: "", rows: items.filter((i) => i.task.dueDate === today) },
    { title: "Coming up", tone: "", rows: items.filter((i) => !i.overdue && i.task.dueDate !== today) },
  ].filter((g) => g.rows.length > 0);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Today</h1>
      {groups.length === 0 ? (
        <p className="panel px-4 py-6 text-lg text-ink-soft">Nothing is assigned to you right now.</p>
      ) : groups.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className={`text-sm font-bold uppercase tracking-wide ${g.tone || "text-ink-soft"}`}>{g.title} · {g.rows.length}</h2>
          <TaskList companyId={companyId} items={g.rows} showProject />
        </section>
      ))}
    </div>
  );
}
