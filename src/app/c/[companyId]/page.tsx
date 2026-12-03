import { redirect } from "next/navigation";
import { homeHref } from "@/lib/roles";
import { getCompanyForMember } from "@/server/services/companies";
import { requireUserId } from "@/server/session";

/** Role-aware entry point: each role lands on its own home. */
export default async function CompanyHome({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const { role } = await getCompanyForMember(await requireUserId(), companyId);
  redirect(homeHref(role, companyId));
}
