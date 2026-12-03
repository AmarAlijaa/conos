import { ROLE_LABEL } from "@/lib/roles";
import Link from "next/link";
import { formatDate } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { loadProjectOr404 } from "@/server/project-loader";
import { getProjectCostSummary } from "@/server/services/expenses";
import { getProjectHealth, getProjectTeam } from "@/server/services/projects";

const Row = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="py-3 sm:grid sm:grid-cols-[12rem_1fr] sm:gap-4">
    <dt className="text-sm text-ink-soft">{label}</dt>
    <dd className="mt-1 break-words sm:mt-0">{value || <span className="text-ink-faint">Not set</span>}</dd>
  </div>
);
function Tile({ label, value, sub, href, alert }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string; alert?: boolean }) {
  const body = (
    <>
      <p className={`text-2xl font-semibold ${alert ? "text-danger" : ""}`}>{value}</p>
      <p className="mt-1 text-sm text-ink-soft">{label}</p>
      {sub && <p className="text-sm text-ink-faint">{sub}</p>}
    </>
  );
  return href ? <Link href={href} className="panel block p-4 hover:bg-slate-surface">{body}</Link> : <div className="panel p-4">{body}</div>;
}

export default async function ProjectOverview({ params }: { params: Promise<{ companyId: string; projectId: string }> }) {
  const { companyId, projectId } = await params;
  const { userId, project: p, managerName, canExpenses } = await loadProjectOr404(companyId, projectId);
  const [health, team, cost] = await Promise.all([
    getProjectHealth(userId, companyId, projectId),
    getProjectTeam(userId, companyId, projectId),
    canExpenses ? getProjectCostSummary(userId, companyId, projectId) : Promise.resolve(null),
  ]);
  const tasks = `/c/${companyId}/tasks?project=${projectId}`;
  const b = cost?.budget;
  const over = b?.remaining.startsWith("-");
  return (
    <div className="space-y-6">
      <section aria-label="Project health" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Open tasks" value={health.open} sub={health.done ? `${health.done} done` : undefined} href={tasks} />
        <Tile label="Overdue" value={health.overdue} alert={health.overdue > 0} href={`${tasks}&due=overdue`} />
        <Tile label="Blocked" value={health.blocked} alert={health.blocked > 0} href={`${tasks}&status=BLOCKED`} />
        <Tile label="Next deadline" value={health.nextDue ? formatDate(health.nextDue) : "—"} sub={health.nextDue ? undefined : "No upcoming due dates"} />
        {cost && (
          b ? (
            <div className="panel col-span-2 p-4 lg:col-span-4">
              <p className="text-sm text-ink-soft">Budget</p>
              <p className="mt-1 text-lg font-semibold">{formatMoney(b.spent, b.currency)} <span className="text-sm font-normal text-ink-soft">of {formatMoney(b.amount, b.currency)}</span></p>
              <p className={`text-sm ${over ? "font-semibold text-danger" : "text-ink-soft"}`}>
                {over ? `Over budget by ${formatMoney(b.remaining.slice(1), b.currency)}` : `${formatMoney(b.remaining, b.currency)} remaining`}
                {" · "}<Link href={`/c/${companyId}/projects/${projectId}/expenses`} className="underline">Expenses</Link>
              </p>
              {cost.otherCurrencies && <p className="mt-1 text-sm text-ink-faint">Expenses in other currencies are not included (no automatic conversion).</p>}
            </div>
          ) : (
            <div className="panel col-span-2 p-4 lg:col-span-4">
              <p className="text-sm text-ink-soft">Spent so far</p>
              {cost.byCurrency.length === 0 ? <p className="mt-1 text-ink-faint">Nothing recorded yet. No budget set.</p> : (
                <p className="mt-1 text-lg font-semibold">{cost.byCurrency.map((c) => formatMoney(c.total, c.currency)).join(" · ")} <Link href={`/c/${companyId}/projects/${projectId}/expenses`} className="text-sm font-normal underline">Expenses</Link></p>
              )}
            </div>
          )
        )}
      </section>

      <dl className="panel divide-y divide-slate-line px-4">
        <Row label="Client" value={p.clientName} />
        <Row label="Site location" value={p.location} />
        <Row label="Project manager" value={managerName} />
        <Row label="Start date" value={p.startDate && formatDate(p.startDate)} />
        <Row label="Target end date" value={p.targetEndDate && formatDate(p.targetEndDate)} />
        <Row label="Budget" value={p.budget ? formatMoney(p.budget, p.currency ?? "") : null} />
        <Row label="Description" value={p.description && <span className="whitespace-pre-wrap">{p.description}</span>} />
      </dl>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Team</h2>
        {team.length === 0 ? <p className="panel px-4 py-3 text-sm text-ink-soft">No team members listed. Use Edit project to add the people working on this job.</p> : (
          <ul className="panel divide-y divide-slate-line">
            {team.map((m) => <li key={m.userId} className="flex items-center justify-between gap-3 px-4 py-3"><span className="truncate font-medium">{m.name}</span><span className="shrink-0 text-sm text-ink-soft">{ROLE_LABEL[m.role]}</span></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
