import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { STATUS_LABEL, type StatusKey } from "@/features/projects/labels";
import { formatDate } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { PROJECT_SORTS, type ProjectSort } from "@/lib/validation";
import { getCompanyForMember } from "@/server/services/companies";
import { listProjects } from "@/server/services/projects";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Projects" };
const FILTERS: { key: string; label: string }[] = [
  { key: "", label: "All" }, { key: "PLANNED", label: "Planned" }, { key: "ACTIVE", label: "Active" },
  { key: "ON_HOLD", label: "On hold" }, { key: "COMPLETED", label: "Completed" }, { key: "ARCHIVED", label: "Archived" },
];

export default async function ProjectsPage({ params, searchParams }: {
  params: Promise<{ companyId: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string; sort?: string; mine?: string }>;
}) {
  const { companyId } = await params;
  const sp = await searchParams;
  const userId = await requireUserId();
  const { role } = await getCompanyForMember(userId, companyId);
  const status = sp.status && sp.status in STATUS_LABEL ? (sp.status as StatusKey) : undefined;
  const sort = (PROJECT_SORTS as readonly string[]).includes(sp.sort ?? "") ? (sp.sort as ProjectSort) : "updated";
  const mine = sp.mine === "1";
  const page = Number.parseInt(sp.page ?? "1", 10) || 1;
  const { items, total, pageSize } = await listProjects(userId, companyId, { status, q: sp.q, page, sort, mine });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (over: Record<string, string>) => {
    const q = new URLSearchParams({ ...(status ? { status } : {}), ...(sp.q ? { q: sp.q } : {}), ...(sort !== "updated" ? { sort } : {}), ...(mine ? { mine: "1" } : {}), ...over });
    for (const [k, v] of [...q]) if (!v) q.delete(k);
    return `/c/${companyId}/projects${q.size ? `?${q}` : ""}`;
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Projects</h1>
        {can(role, "projects:create") && <Link href={`/c/${companyId}/projects/new`} className="btn">New project</Link>}
      </div>
      <form className="flex gap-2" role="search">
        {status && <input type="hidden" name="status" value={status} />}
        {mine && <input type="hidden" name="mine" value="1" />}
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Search name, code or client" aria-label="Search projects" className="input max-w-sm" />
        <label htmlFor="p-sort" className="sr-only">Sort by</label>
        <select id="p-sort" name="sort" defaultValue={sort} className="input w-auto">
          <option value="updated">Recently updated</option><option value="name">Name</option><option value="due">Target end date</option><option value="status">Status</option>
        </select>
        <button className="btn-quiet">Apply</button>
      </form>
      <nav aria-label="Filter by status" className="flex gap-2 overflow-x-auto pb-1">
        <Link href={href({ mine: mine ? "" : "1", page: "" })} aria-pressed={mine}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${mine ? "border-signal bg-signal text-white" : "border-slate-line bg-white text-ink-soft"}`}>My projects</Link>
        {FILTERS.map((f) => {
          const active = (status ?? "") === f.key;
          return (
            <Link key={f.key} href={href({ status: f.key, page: "" })} aria-current={active ? "page" : undefined}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${active ? "border-steel bg-steel text-white" : "border-slate-line bg-white text-ink-soft"}`}>
              {f.label}
            </Link>
          );
        })}
      </nav>
      {items.length === 0 ? (
        <div className="panel p-6">
          <h2 className="font-semibold">{sp.q || status || mine ? "No projects match" : "No projects yet"}</h2>
          <p className="mt-1 text-ink-soft">{sp.q || status || mine ? "Try a different search or filter." : can(role, "projects:create") ? "Create your first project to start organising work." : "Ask an admin or project manager to create one."}</p>
        </div>
      ) : (
        <ul className="panel divide-y divide-slate-line">
          {items.map(({ project: p, managerName, stats }) => (
            <li key={p.id}>
              <Link href={`/c/${companyId}/projects/${p.id}`} className="grid gap-1 px-4 py-3 hover:bg-slate-surface sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name}{p.code && <span className="ml-2 text-sm font-normal text-ink-faint">{p.code}</span>}</p>
                  <p className="truncate text-sm text-ink-soft">{[p.clientName, p.location].filter(Boolean).join(" · ") || "No client or location"}</p>
                  <p className="text-sm text-ink-faint">{managerName ? `Managed by ${managerName}` : "No manager"}{p.targetEndDate ? ` · due ${formatDate(p.targetEndDate)}` : ""}</p>
                  <p className="text-sm">{stats.open === 0 && stats.done === 0 ? <span className="text-ink-faint">No tasks yet</span> : <><span className="text-ink-soft">{stats.open} open</span>{stats.overdue > 0 && <span className="ml-2 font-semibold text-danger">{stats.overdue} overdue</span>}{stats.blocked > 0 && <span className="ml-2 font-semibold text-danger">{stats.blocked} blocked</span>}</>}</p>
                </div>
                <StatusBadge status={p.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between text-sm">
          {page > 1 ? <Link className="btn-quiet" href={href({ page: String(page - 1) })}>Previous</Link> : <span />}
          <span className="text-ink-soft">Page {page} of {pages} · {total} projects</span>
          {page < pages ? <Link className="btn-quiet" href={href({ page: String(page + 1) })}>Next</Link> : <span />}
        </div>
      )}
    </div>
  );
}
