import Link from "next/link";
import { notFound } from "next/navigation";
import { NavLinks } from "@/components/nav-links";
import { signOutAction } from "@/features/auth/actions";
import type { Role } from "@/db/schema";
import { NotFoundError } from "@/lib/errors";
import { navFor, ROLE_LABEL } from "@/lib/roles";
import { getCompanyForMember } from "@/server/services/companies";
import { requireUserId } from "@/server/session";

export default async function CompanyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const userId = await requireUserId();
  let name: string;
  let role: Role;
  try {
    ({ company: { name }, role } = await getCompanyForMember(userId, companyId));
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  const items = navFor(role);
  const badge = <span className="rounded bg-hivis px-2 py-0.5 text-xs font-semibold text-ink">{ROLE_LABEL[role]}</span>;
  const account = `/c/${companyId}/settings`;
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-steel p-4 text-white lg:flex">
        <p className="truncate px-3 text-lg font-bold">{name}</p>
        <div className="mb-6 mt-2 px-3">{badge}</div>
        <nav aria-label="Workspace" className="flex-1"><NavLinks companyId={companyId} items={items} variant="side" /></nav>
        <div className="space-y-1 border-t border-white/15 pt-3 text-sm">
          {role !== "WORKER" && <Link href={account} className="flex min-h-11 items-center rounded-md px-3 text-white/75 hover:bg-white/10 hover:text-white">Settings</Link>}
          <form action={signOutAction}><button className="flex min-h-11 w-full items-center rounded-md px-3 text-left text-white/75 hover:bg-white/10 hover:text-white">Sign out</button></form>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 bg-steel px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0"><p className="truncate font-bold">{name}</p><div className="mt-1">{badge}</div></div>
            <details className="relative">
              <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-md text-sm underline-offset-2 hover:bg-white/10">Menu</summary>
              <div className="absolute right-0 mt-1 w-44 rounded-md bg-white p-1 text-ink shadow-lg">
                <Link href={account} className="flex min-h-11 items-center rounded px-3 text-sm hover:bg-slate-surface">{role === "WORKER" ? "Account" : "Settings"}</Link>
                <form action={signOutAction}><button className="flex min-h-11 w-full items-center rounded px-3 text-left text-sm hover:bg-slate-surface">Sign out</button></form>
              </div>
            </details>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-6 pb-28 lg:px-8 lg:py-8 lg:pb-10">{children}</main>
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          <NavLinks companyId={companyId} items={items} variant="bottom" />
        </nav>
      </div>
    </div>
  );
}
