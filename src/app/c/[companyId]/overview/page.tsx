import Link from "next/link";
import { redirect } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { TaskList } from "@/components/task-list";
import { describeActivity } from "@/features/projects/labels";
import { formatDateTimeIn } from "@/lib/dates";
import { formatDate } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { getCompanyForMember } from "@/server/services/companies";
import { DUE_SOON_DAYS, getDashboard } from "@/server/services/dashboard";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Overview" };

function Section({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {href && <Link href={href} className="text-sm text-signal-dark underline">View all</Link>}
      </div>
      {children}
    </section>
  );
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="panel px-4 py-3 text-sm text-ink-soft">{children}</p>;

export default async function OverviewPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const userId = await requireUserId();
  const { company, role } = await getCompanyForMember(userId, companyId);
  if (!can(role, "dashboard:view")) redirect(`/c/${companyId}/today`);
  const d = await getDashboard(userId, companyId);
  const base = `/c/${companyId}`;
  const noWork = d.kpis.activeProjects === 0 && d.kpis.openTasks === 0;

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">{company.name}</h1>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Active projects" value={d.kpis.activeProjects} href={`${base}/projects?status=ACTIVE`} />
        <KpiCard label="Open tasks" value={d.kpis.openTasks} href={`${base}/tasks`} />
        <KpiCard label="Overdue tasks" value={d.kpis.overdueTasks} href={`${base}/tasks?due=overdue`} tone="alert" />
        <KpiCard label="Blocked tasks" value={d.kpis.blockedTasks} href={`${base}/tasks?status=BLOCKED`} tone="alert" />
      </div>

      {noWork && (
        <div className="panel p-5">
          <h2 className="font-semibold">Nothing here yet</h2>
          <p className="mt-1 max-w-prose text-ink-soft">
            {can(role, "projects:create") ? "Create a project and add tasks to see what needs attention." : "Once projects and tasks exist, what needs attention appears here."}
          </p>
          {can(role, "projects:create") && <Link href={`${base}/projects/new`} className="btn mt-4 inline-flex">New project</Link>}
        </div>
      )}

      {d.overdue.length > 0 && (
        <Section title="Overdue" href={`${base}/tasks?due=overdue`}>
          <TaskList companyId={companyId} items={d.overdue} showProject />
        </Section>
      )}
      {d.blocked.length > 0 && (
        <Section title="Blocked" href={`${base}/tasks?status=BLOCKED`}>
          <TaskList companyId={companyId} items={d.blocked} showProject />
        </Section>
      )}

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="My tasks" href={`${base}/tasks?assignee=me`}>
          {d.mine.length ? <TaskList companyId={companyId} items={d.mine} showProject /> : <Empty>No open tasks are assigned to you.</Empty>}
        </Section>
        <Section title={`Due in the next ${DUE_SOON_DAYS} days`} href={`${base}/tasks?due=week`}>
          {d.dueSoon.length ? <TaskList companyId={companyId} items={d.dueSoon} showProject /> : <Empty>No tasks are due this week.</Empty>}
        </Section>
      </div>

      <Section title="Active projects" href={`${base}/projects?status=ACTIVE`}>
        {d.activeProjects.length === 0 ? <Empty>No active projects. Set a project&apos;s status to Active to see it here.</Empty> : (
          <ul className="panel divide-y divide-slate-line">
            {d.activeProjects.map((p) => (
              <li key={p.id}>
                <Link href={`${base}/projects/${p.id}`} className="grid gap-1 px-4 py-3 hover:bg-slate-surface sm:grid-cols-[1fr_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}{p.code && <span className="ml-2 text-sm font-normal text-ink-faint">{p.code}</span>}</p>
                    <p className="truncate text-sm text-ink-soft">{p.managerName ? `Managed by ${p.managerName}` : "No manager"}{p.targetEndDate ? ` · due ${formatDate(p.targetEndDate)}` : ""}</p>
                  </div>
                  <p className="text-sm">
                    <span className="text-ink-soft">{p.openTasks} open</span>
                    {p.overdueTasks > 0 && <span className="ml-2 font-semibold text-danger">{p.overdueTasks} overdue</span>}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {d.kpis.activeProjects > d.activeProjects.length && <p className="text-sm text-ink-soft">Showing {d.activeProjects.length} of {d.kpis.activeProjects} active projects.</p>}
      </Section>

      <Section title="Recent activity">
        {d.recent.length === 0 ? <Empty>No activity yet.</Empty> : (
          <ul className="panel divide-y divide-slate-line">
            {d.recent.map((e) => {
              const href = e.entityType === "task" && e.action !== "task.deleted" ? `${base}/tasks/${e.entityId}` : e.entityType === "project" && e.projectName ? `${base}/projects/${e.entityId}` : null;
              const line = <><span className="font-medium">{e.actorName ?? "Someone"}</span> {describeActivity(e.action, e.metadata, e.projectName)}</>;
              return (
                <li key={e.id} className="px-4 py-3">
                  <p className="break-words">{href ? <Link href={href} className="hover:underline">{line}</Link> : line}</p>
                  <p className="text-sm text-ink-faint"><time dateTime={e.createdAt.toISOString()}>{formatDateTimeIn(e.createdAt, d.timeZone)}</time> <span className="sr-only">{d.timeZone}</span></p>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}
