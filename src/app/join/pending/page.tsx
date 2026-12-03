import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { listUserCompanies } from "@/server/services/companies";
import { listMyJoinRequests } from "@/server/services/onboarding";
import { requireUserId } from "@/server/session";

export const metadata = { title: "Waiting for approval" };
const STATUS = { PENDING: "Waiting for approval", APPROVED: "Approved", REJECTED: "Declined" } as const;

export default async function PendingPage() {
  const userId = await requireUserId();
  const [companies, requests] = await Promise.all([listUserCompanies(userId), listMyJoinRequests(userId)]);
  if (companies.length > 0) redirect("/"); // approved: straight into the workspace
  return (
    <AuthShell title="Request sent">
      {requests.length === 0 ? <p className="text-ink-soft">You have no join requests.</p> : (
        <ul className="divide-y divide-slate-line">
          {requests.map((r) => (
            <li key={r.id} className="py-3">
              <p className="font-medium">{r.companyName}</p>
              <p className={`text-sm ${r.status === "REJECTED" ? "text-danger" : "text-ink-soft"}`}>{STATUS[r.status]}</p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-sm text-ink-soft">A manager at your company has to approve you. Refresh this page, or sign in again later.</p>
      <div className="mt-4 flex gap-2"><Link href="/join/pending" className="btn-quiet">Refresh</Link><Link href="/onboarding" className="btn-quiet">Use a different code</Link></div>
    </AuthShell>
  );
}
