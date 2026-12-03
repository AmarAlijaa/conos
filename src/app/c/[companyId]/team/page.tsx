import { decideJoinAction } from "@/features/onboarding/actions";
import { JoinCodePanel } from "@/features/onboarding/forms";
import { InviteForm } from "@/features/members/invite-form";
import { ROLE_LABEL } from "@/lib/roles";
import { can } from "@/lib/permissions";
import { getCompanyForMember } from "@/server/services/companies";
import { listMembers } from "@/server/services/members";
import { getJoinCode, listPendingJoinRequests } from "@/server/services/onboarding";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Team" };

export default async function TeamPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const userId = await requireUserId();
  const { role } = await getCompanyForMember(userId, companyId);
  const members = await listMembers(userId, companyId);
  const manage = can(role, "members:invite");
  const [pending, code] = manage ? await Promise.all([listPendingJoinRequests(userId, companyId), getJoinCode(userId, companyId)]) : [[], null];
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Team</h1>
      {manage && pending.length > 0 && (
        <section aria-labelledby="req-h" className="space-y-3">
          <h2 id="req-h" className="text-lg font-semibold">Waiting for your approval · {pending.length}</h2>
          <ul className="panel divide-y divide-slate-line">
            {pending.map((r) => (
              <li key={r.id} className="space-y-3 px-4 py-3">
                <div className="min-w-0"><p className="truncate font-medium">{r.name}</p><p className="truncate text-sm text-ink-faint">{r.email}</p></div>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={decideJoinAction.bind(null, companyId, r.id, "approve")} className="flex flex-wrap items-center gap-2">
                    <label htmlFor={`role-${r.id}`} className="sr-only">Role for {r.name}</label>
                    <select id={`role-${r.id}`} name="role" defaultValue="WORKER" className="input w-auto">
                      <option value="WORKER">Field worker</option><option value="SUPERVISOR">Site supervisor</option><option value="MANAGER">Manager</option>
                    </select>
                    <button className="btn">Approve</button>
                  </form>
                  <form action={decideJoinAction.bind(null, companyId, r.id, "reject")}><button className="btn-quiet">Decline</button></form>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul className="panel divide-y divide-slate-line">
        {members.map((m) => (
          <li key={m.membershipId} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0"><p className="truncate font-medium">{m.name}</p><p className="truncate text-sm text-ink-faint">{m.email}</p></div>
            <p className="shrink-0 text-sm text-ink-soft">{ROLE_LABEL[m.role]}{m.status === "DEACTIVATED" ? " (deactivated)" : ""}</p>
          </li>
        ))}
      </ul>
      {manage && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="panel p-5">
            <h2 className="mb-4 font-semibold">Company code</h2>
            <JoinCodePanel companyId={companyId} code={code} />
          </section>
          <section className="panel p-5">
            <h2 className="mb-4 font-semibold">Invite a teammate</h2>
            <InviteForm companyId={companyId} />
          </section>
        </div>
      )}
    </div>
  );
}
